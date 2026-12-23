begin;
create table public.jw2_monthly_summary (
 owner_id uuid not null default auth.uid(),
 outlet_id uuid not null,
 period text not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 turnover bigint not null check(turnover between 0 and 9007199254740991),
 received bigint not null check(received between 0 and 9007199254740991),
 total_expenses bigint not null check(total_expenses between 0 and 9007199254740991),
 annual_rent bigint check(annual_rent between 0 and 9007199254740991),
 source text not null default 'manual' check(source in ('pdf','manual')),
 updated_at timestamptz not null default now(),
 primary key(owner_id,outlet_id,period),
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict
);
alter table public.jw2_monthly_summary enable row level security;
revoke all on public.jw2_monthly_summary from public,anon,authenticated;
grant select,insert on public.jw2_monthly_summary to authenticated;
grant update(turnover,received,total_expenses,annual_rent,source,updated_at) on public.jw2_monthly_summary to authenticated;
create policy owner_select on public.jw2_monthly_summary for select to authenticated using (owner_id=(select auth.uid()));
create policy owner_insert on public.jw2_monthly_summary for insert to authenticated with check (owner_id=(select auth.uid()));
create policy owner_update on public.jw2_monthly_summary for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy approved_owner_only on public.jw2_monthly_summary as restrictive for all to authenticated using (exists(select 1 from public.jw2_owner_access where owner_id=(select auth.uid()))) with check (exists(select 1 from public.jw2_owner_access where owner_id=(select auth.uid())));
commit;
