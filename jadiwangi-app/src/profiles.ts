import { defaultPayrollInput, defaultPayrollRates, type PayrollInput, type PayrollRates } from './payroll';

export const components = [
  ['baseSalary', 'Gaji pokok'], ['allowance', 'Tunjangan kasir & keuangan'],
  ['mealDays', 'Uang makan'], ['ironingKg', 'Setrika'], ['washingKg', 'Cuci'],
  ['deliveryTrips', 'Antar jemput'], ['cashAdvance', 'Kasbon'],
] as const;
export type Component = keyof PayrollInput;
export type Profile = {
  name: string; position: string; enabled: Component[];
  baseSalary: number; allowance: number; rates: PayrollRates;
};
export const newProfile = (): Profile => ({
  name: '', position: '', enabled: components.map(([key]) => key),
  baseSalary: 0, allowance: 0, rates: { ...defaultPayrollRates },
});
export function inputsFor(p: Profile): PayrollInput {
  return { ...defaultPayrollInput, baseSalary: p.enabled.includes('baseSalary') ? p.baseSalary : 0,
    allowance: p.enabled.includes('allowance') ? p.allowance : 0 };
}
