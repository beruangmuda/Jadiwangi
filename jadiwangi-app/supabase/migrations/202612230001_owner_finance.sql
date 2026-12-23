-- Isolated Codex v2 tables; never modifies the old Emergent tables.
-- Apply to a dedicated project/staging after owner approves; no production data migration.
begin;
create table public.jw2_outlets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique(owner_id, name), unique(owner_id,id)
);
create table public.jw2_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  outlet_id uuid not null,
  employee_key text not null check(length(employee_key) between 1 and 100),
  profile jsonb not null check(jsonb_typeof(profile)='object'),
  updated_at timestamptz not null default now(),
  foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
  unique(owner_id,outlet_id,employee_key)
);
create table public.jw2_payroll (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  outlet_id uuid not null,
  employee_key text not null check(length(employee_key) between 1 and 100),
  period text not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  detail jsonb not null check(jsonb_typeof(detail)='object'),
  updated_at timestamptz not null default now(),
  foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
  foreign key(owner_id,outlet_id,employee_key) references public.jw2_profiles(owner_id,outlet_id,employee_key) on delete restrict,
  unique(owner_id,outlet_id,employee_key,period)
);
create table public.jw2_months (
  owner_id uuid not null default auth.uid(),
  outlet_id uuid not null,
  period text not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  revenue bigint check(revenue is null or revenue between 0 and 9007199254740991),
  payroll_complete boolean not null default false,
  foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
  primary key(owner_id,outlet_id,period)
);
create table public.jw2_archives (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  outlet_id uuid not null,
  employee_key text not null,
  period text not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  detail jsonb not null check(jsonb_typeof(detail)='object'),
  foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
  unique(owner_id,outlet_id,employee_key,period)
);
create table public.jw2_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  outlet_id uuid not null,
  client_id text not null check(length(client_id) between 1 and 120),
  business_date date not null default ((now() at time zone 'Asia/Jakarta')::date),
  kind text not null check(kind in ('income','expense')),
  category text not null check(length(trim(category)) between 1 and 80),
  amount bigint not null check(amount between 1 and 9007199254740991),
  method text not null check(method in ('cash','qris','transfer','other')),
  note text not null default '' check(length(note)<=500),
  created_at timestamptz not null default now(),
  foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
  unique(owner_id,outlet_id,client_id)
);
create index jw2_ledger_owner_outlet_date_idx on public.jw2_ledger(owner_id,outlet_id,business_date desc,created_at desc);
-- Each record belongs to explicitly authenticated owner; no anonymous access.
do $$
declare tbl text;
begin
  foreach tbl in array array['jw2_outlets','jw2_profiles','jw2_payroll','jw2_months','jw2_archives','jw2_ledger'] loop
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on public.%I from anon, public, authenticated',tbl);
    execute format('grant select, insert on public.%I to authenticated',tbl);
    execute format('create policy owner_select on public.%I for select to authenticated using (owner_id=(select auth.uid()))',tbl);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check (owner_id=(select auth.uid()))',tbl);
    if tbl in ('jw2_profiles','jw2_payroll','jw2_months') then
      execute format('grant update on public.%I to authenticated',tbl);
      execute format('create policy owner_update on public.%I for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()))',tbl);
    end if;
  end loop;
end $$;
commit;
