begin;
-- The existing restrictive approved_owner_only policy remains in force.
-- Allow revisions of transaction details, not its identity or ownership.
grant update (business_date,kind,category,amount,method,note) on public.jw2_ledger to authenticated;
grant delete on public.jw2_ledger to authenticated;
create policy owner_update on public.jw2_ledger for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy owner_delete on public.jw2_ledger for delete to authenticated using (owner_id=(select auth.uid()));
commit;
