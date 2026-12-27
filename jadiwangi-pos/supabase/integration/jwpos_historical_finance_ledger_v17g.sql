-- Private immutable historical cash ledger from monthly combined Keuangan sheets.
-- Per-cashbox tabs duplicate rows; do not import them a second time.
-- This archive is independent of operational payments and expenses; reconcile summary separately.
create table jwpos_shared.historical_finance_months(
 outlet_id uuid not null references public.jw2_outlets(id),month date not null check(extract(day from month)=1),
 source_file text not null,source_sha256 text not null check(source_sha256 ~ '^[0-9a-f]{64}$'),row_count integer not null check(row_count>=0),
 debit_total bigint not null check(debit_total>=0),credit_total bigint not null check(credit_total>=0),revenue_received bigint not null check(revenue_received>=0),deposit_received bigint not null check(deposit_received>=0),closing_total bigint not null,
 imported_at timestamptz not null default now(),primary key(outlet_id,month),check(closing_total=debit_total-credit_total)
);
create table jwpos_shared.historical_finance_entries(
 outlet_id uuid not null,month date not null,source_row integer not null check(source_row>=10),entry_date date not null,description text not null,cashbox text not null,category text not null,debit bigint not null check(debit>=0),credit bigint not null check(credit>=0),running_total bigint not null,
 primary key(outlet_id,month,source_row),foreign key(outlet_id,month) references jwpos_shared.historical_finance_months(outlet_id,month),
 check(entry_date>=month and entry_date<(month+interval '1 month')::date),check(not(debit>0 and credit>0))
);
create index historical_finance_entries_outlet_date_idx on jwpos_shared.historical_finance_entries(outlet_id,entry_date);
alter table jwpos_shared.historical_finance_months enable row level security;
alter table jwpos_shared.historical_finance_entries enable row level security;
revoke all on jwpos_shared.historical_finance_months,jwpos_shared.historical_finance_entries from public,anon,authenticated;
