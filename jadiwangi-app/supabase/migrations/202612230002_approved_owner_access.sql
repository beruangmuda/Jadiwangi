begin;
create table public.jw2_owner_access (
  owner_id uuid primary key references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.jw2_owner_access enable row level security;
revoke all on public.jw2_owner_access from anon, public, authenticated;
grant select on public.jw2_owner_access to authenticated;
create policy owner_access_read on public.jw2_owner_access for select to authenticated using (owner_id=(select auth.uid()));
-- Allow only explicitly provisioned application owners. The existing per-owner policies remain in effect.
do $$
declare tbl text;
begin
 foreach tbl in array array['jw2_outlets','jw2_profiles','jw2_payroll','jw2_months','jw2_archives','jw2_ledger'] loop
   execute format('create policy approved_owner_only on public.%I as restrictive for all to authenticated using (exists(select 1 from public.jw2_owner_access where owner_id=(select auth.uid()))) with check (exists(select 1 from public.jw2_owner_access where owner_id=(select auth.uid())))',tbl);
 end loop;
end $$;
commit;
