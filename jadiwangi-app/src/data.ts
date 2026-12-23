import type { Profile } from './profiles';
import type { MonthlySettings } from './businessReport';
import type { LedgerEntry } from './finance';
import { calculatePayroll, type PayrollInput, type PayrollRates } from './payroll';
import type { PayrollEntry } from './PayrollScreen';
import type { MonthlyReport } from './ReportScreen';

export type PayrollRecord = {
  id: string;
  month: string;
  employee: string;
  position: string;
  baseSalary: number;
  allowance: number;
  meal: number;
  ironing: number;
  washing: number;
  washingPiecesPay?: number;
  delivery: number;
  cashAdvance: number;
  lateDeduction?: number;
  input?: PayrollInput;
  rates?: PayrollRates;
};

export type MonthRecord = { month: string; revenue: number | null; payrollComplete: boolean } & MonthlySettings;
export type ArchiveRecord = { id: string; month: string; employee: string; position: string; gross: number; net: number; source: string };
export type Book = { profiles?: Profile[]; payroll: PayrollRecord[]; months: MonthRecord[]; archives: ArchiveRecord[]; ledger?: LedgerEntry[] };

export const emptyBook: Book = { payroll: [], months: [], archives: [] };

export function jakartaMonth() {
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date());
  return [parts.find(({ type }) => type === 'year')?.value, parts.find(({ type }) => type === 'month')?.value].join('-');
}

export function grossPay(record: PayrollRecord) {
  return record.baseSalary + record.allowance + record.meal + record.ironing + record.washing + (record.washingPiecesPay??0) + record.delivery;
}

export function toPayrollRecord(entry: PayrollEntry): Omit<PayrollRecord, 'id'> {
  const employee = entry.employee.trim();
  if (!employee || !/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month)) {
    throw new Error('Isi nama pegawai dan periode gaji.');
  }
  const { totals } = calculatePayroll(entry.input, entry.rates);
  if (!totals) throw new Error('Periksa angka gaji sebelum menyimpan.');
  const { gross, net, ...amounts } = totals;
  return {
    ...amounts, month: entry.month, employee, position: entry.position.trim(),
    input: {...entry.input,washingPieces:entry.input.washingPieces??0}, rates: {...entry.rates,washingPerPiece:entry.rates.washingPerPiece??0},
  };
}

export function summarizeYear(book: Book, year: number, employee = ''): MonthlyReport[] {
  const employeeKey = (record: { month: string; employee: string }) =>
    record.month + ':' + record.employee.trim().toLowerCase().replace(/\s+/g, ' ');
  const records = new Map(book.archives.map((row) => [employeeKey(row), { ...row, payrollCost: row.gross }]));
  for (const row of book.payroll) {
    const gross = grossPay(row);
    records.set(employeeKey(row), { ...row, gross, net: gross - row.cashAdvance - (row.lateDeduction ?? 0), payrollCost: gross - (row.lateDeduction ?? 0), source: '' });
  }
  return Array.from({ length: 12 }, (_, index) => {
    const month = year + '-' + String(index + 1).padStart(2, '0');
    const rows = [...records.values()].filter((record) => record.month === month);
    const detail = book.months.find((record) => record.month === month);
    const individual = rows.filter((record) => record.employee.trim().toLowerCase() === employee.trim().toLowerCase());
    const payrollComplete = detail?.payrollComplete ?? false;
    return {
      month,
      employeeNet: individual.length ? individual.reduce((amount, row) => amount + row.net, 0) : null,
      payrollGross: rows.length || payrollComplete ? rows.reduce((amount, row) => amount + row.gross, 0) : null,
      payrollNet: rows.length || payrollComplete ? rows.reduce((amount, row) => amount + row.net, 0) : null,
      payrollCost: rows.length || payrollComplete ? rows.reduce((amount, row) => amount + row.payrollCost, 0) : null,
      revenue: detail?.revenue ?? null,
      payrollComplete,
    };
  });
}

export function exampleBook(year: number): Book {
  const payroll: PayrollRecord[] = [];
  const months: MonthRecord[] = [];
  for (let number = 1; number <= 12; number++) {
    const month = year + '-' + String(number).padStart(2, '0');
    if (number === 3 || number === 7) continue;
    const individual: PayrollRecord = {
      id: 'contoh-a-' + month, month, employee: 'Karyawan A', position: 'Produksi',
      baseSalary: 540000, allowance: 100000, meal: 240000 + number * 15000,
      ironing: 440000 + (number % 4) * 97000, washing: 63000 + number * 4000,
      delivery: 20000, cashAdvance: (number % 3) * 65000,
    };
    payroll.push(individual, {
      ...individual, id: 'contoh-pegawai-' + month, employee: 'Pegawai contoh', position: 'Produksi',
      allowance: 0, delivery: 0, ironing: 330000 + number * 17000, cashAdvance: 0,
    });
    months.push({ month, revenue: 10400000 + (number % 5) * 1200000, payrollComplete: number !== 11 });
  }
  return { payroll, months, archives: [] };
}
