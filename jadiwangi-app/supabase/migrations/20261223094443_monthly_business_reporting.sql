alter table public.jw2_months
  add column laundry_kg numeric(12,2) check (laundry_kg is null or laundry_kg between 0 and 100000000),
  add column annual_rent bigint check (annual_rent is null or annual_rent between 0 and 9007199254740991),
  add column production_labor_pct integer check (production_labor_pct is null or production_labor_pct between 0 and 100),
  add column production_utility_pct integer check (production_utility_pct is null or production_utility_pct between 0 and 100);
comment on column public.jw2_months.laundry_kg is 'Actual completed laundry kilograms used for estimated cost per kg.';
comment on column public.jw2_months.annual_rent is 'Annual rent saving target, not an operating expense.';
comment on column public.jw2_months.production_labor_pct is 'Owner-selected share of payroll cost allocated to production.';
comment on column public.jw2_months.production_utility_pct is 'Owner-selected share of water/electricity allocated to production.';
