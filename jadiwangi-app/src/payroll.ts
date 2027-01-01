export type PayrollNumber = string | number;

export type PayrollInput = {
  baseSalary: PayrollNumber;
  allowance: PayrollNumber;
  mealDays: PayrollNumber;
  ironingKg: PayrollNumber;
  washingKg: PayrollNumber;
  washingPieces?: PayrollNumber;
  deliveryTrips: PayrollNumber;
  cashAdvance: PayrollNumber;
  lateDeduction: PayrollNumber;
  lateCount?: PayrollNumber;
};

export type PayrollRates = {
  mealPerDay: PayrollNumber;
  ironingPerKg: PayrollNumber;
  washingPerKg: PayrollNumber;
  washingPerPiece?: PayrollNumber;
  deliveryPerTrip: PayrollNumber;
};

export type PayrollField = keyof PayrollInput | keyof PayrollRates;

export type PayrollTotals = {
  baseSalary: number;
  allowance: number;
  meal: number;
  ironing: number;
  washing: number;
  washingPiecesPay: number;
  delivery: number;
  gross: number;
  cashAdvance: number;
  lateDeduction: number;
  net: number;
};

export type PayrollCalculation = {
  totals: PayrollTotals | null;
  errors: Partial<Record<PayrollField | 'total', string>>;
};

export const defaultPayrollInput: Readonly<PayrollInput> = {
  baseSalary: 0,
  allowance: 0,
  mealDays: 0,
  ironingKg: 0,
  washingKg: 0,
  washingPieces: 0,
  deliveryTrips: 0,
  cashAdvance: 0,
  lateDeduction: 0,
};

export const defaultPayrollRates: Readonly<PayrollRates> = {
  mealPerDay: 15_000,
  ironingPerKg: 1_000,
  washingPerKg: 300,
  washingPerPiece: 0,
  deliveryPerTrip: 5_000,
};

type Decimal = { units: bigint; scale: number };
const maxSafeRupiah = BigInt(Number.MAX_SAFE_INTEGER);

const fieldKinds = {
  baseSalary: 'decimal',
  allowance: 'decimal',
  mealDays: 'whole',
  ironingKg: 'decimal',
  washingKg: 'decimal',
  washingPieces: 'whole',
  deliveryTrips: 'whole',
  cashAdvance: 'decimal',
  lateDeduction: 'decimal',
  lateCount: 'whole',
  mealPerDay: 'decimal',
  ironingPerKg: 'decimal',
  washingPerKg: 'decimal',
  washingPerPiece: 'decimal',
  deliveryPerTrip: 'decimal',
} as const satisfies Record<PayrollField, 'whole' | 'decimal'>;

const payrollFields = Object.keys(fieldKinds) as PayrollField[];

function powerOfTen(exponent: number) {
  return 10n ** BigInt(exponent);
}

function normalizePayrollNumber(input: PayrollNumber) {
  if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? String(input) : null;
  if (typeof input !== 'string' || input.length > 128) return null;
  const value = input.trim().replace(/^rp\.?\s*/i, '');
  if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(value)) {
    return value.replace(/\./g, '').replace(',', '.');
  }
  if (/^(?:\d+|\d*[.,]\d+)$/.test(value)) {
    return value.replace(',', '.').replace(/^\./, '0.');
  }
  return null;
}

function readDecimal(input: PayrollNumber): Decimal | null {
  const normalized = normalizePayrollNumber(input);
  if (normalized === null) return null;

  const parts = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(normalized);
  if (!parts) return null;

  const [, whole, fraction = '', exponent = '0'] = parts;
  const scale = fraction.length - Number(exponent);
  const units = BigInt(whole + fraction);
  const decimal = scale < 0 ? { units: units * powerOfTen(-scale), scale: 0 } : { units, scale };
  return decimal.units <= maxSafeRupiah * powerOfTen(decimal.scale) ? decimal : null;
}

export function parsePayrollNumber(input: PayrollNumber): number | null {
  const decimal = readDecimal(input);
  return decimal ? Number(decimal.units.toString() + 'e-' + decimal.scale) : null;
}

function multiply(first: Decimal, second: Decimal): Decimal {
  return { units: first.units * second.units, scale: first.scale + second.scale };
}

function roundRupiah(decimal: Decimal) {
  const divisor = powerOfTen(decimal.scale);
  return (decimal.units + divisor / 2n) / divisor;
}

export function calculatePayroll(
  input: Readonly<PayrollInput>,
  rates: Readonly<PayrollRates> = defaultPayrollRates,
): PayrollCalculation {
  const values = { ...input, lateDeduction: input.lateDeduction ?? 0, lateCount: input.lateCount===''?0:input.lateCount??0, washingPieces: input.washingPieces ?? 0, ...rates, washingPerPiece: rates.washingPerPiece ?? 0 };
  const decimals = {} as Record<PayrollField, Decimal>;
  const errors: PayrollCalculation['errors'] = {};

  for (const field of payrollFields) {
    const decimal = readDecimal(values[field]);
    if (!decimal) {
      errors[field] = 'Masukkan angka rupiah atau jumlah yang valid, nol atau lebih.';
      continue;
    }
    if (fieldKinds[field] === 'whole' && decimal.units % powerOfTen(decimal.scale) !== 0n) {
      errors[field] = 'Masukkan jumlah bulat, nol atau lebih.';
      continue;
    }
    decimals[field] = decimal;
  }
  if (Object.keys(errors).length) return { totals: null, errors };

  const baseSalary = roundRupiah(decimals.baseSalary);
  const allowance = roundRupiah(decimals.allowance);
  const meal = roundRupiah(multiply(decimals.mealDays, decimals.mealPerDay));
  const ironing = roundRupiah(multiply(decimals.ironingKg, decimals.ironingPerKg));
  const washing = roundRupiah(multiply(decimals.washingKg, decimals.washingPerKg));
  const washingPiecesPay = roundRupiah(multiply(decimals.washingPieces, decimals.washingPerPiece));
  const delivery = roundRupiah(multiply(decimals.deliveryTrips, decimals.deliveryPerTrip));
  const gross = baseSalary + allowance + meal + ironing + washing + washingPiecesPay + delivery;
  const cashAdvance = roundRupiah(decimals.cashAdvance);
  const lateDeduction = roundRupiah(decimals.lateDeduction);
  const net = gross - cashAdvance - lateDeduction;

  if (gross > maxSafeRupiah || cashAdvance + lateDeduction > maxSafeRupiah) {
    return { totals: null, errors: { total: 'Total gaji terlalu besar untuk dihitung.' } };
  }

  return {
    totals: {
      baseSalary: Number(baseSalary),
      allowance: Number(allowance),
      meal: Number(meal),
      ironing: Number(ironing),
      washing: Number(washing),
      washingPiecesPay: Number(washingPiecesPay),
      delivery: Number(delivery),
      gross: Number(gross),
      cashAdvance: Number(cashAdvance),
      lateDeduction: Number(lateDeduction),
      net: Number(net),
    },
    errors,
  };
}

/** Replace only enabled piece-rate fields with measured POS output; leave all
 * other salary amounts and deductions untouched. Saving the slip remains explicit. */
export function applyProductionToPayroll(input:PayrollInput,enabled:readonly (keyof PayrollInput)[],work:{washingKg:number;ironingKg:number;washingPieces:number}):PayrollInput{
 if(![work.washingKg,work.ironingKg,work.washingPieces].every(v=>Number.isFinite(v)&&v>=0)||!Number.isInteger(work.washingPieces))throw Error('Data pekerjaan POS tidak valid.');
 return {...input,...(enabled.includes('washingKg')?{washingKg:work.washingKg}:{}),...(enabled.includes('ironingKg')?{ironingKg:work.ironingKg}:{}),...(enabled.includes('washingPieces')?{washingPieces:work.washingPieces}:{})};
}
