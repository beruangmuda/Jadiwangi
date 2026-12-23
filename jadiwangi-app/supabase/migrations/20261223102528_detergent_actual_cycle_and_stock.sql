create table public.jw2_detergent_cycles (
 owner_id uuid not null default auth.uid(),
 outlet_id uuid not null,
 start_date date not null,
 end_date date not null check(end_date>start_date),
 manual_segments jsonb not null default '{}'::jsonb check(jsonb_typeof(manual_segments)='object'),
 stock_before_next numeric(12,2) not null check(stock_before_next between 0 and 10000),
 updated_at timestamptz not null default now(),
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
 primary key(owner_id,outlet_id,start_date,end_date)
);
create table public.jw2_detergent_stock (
 owner_id uuid not null default auth.uid(),
 outlet_id uuid not null,
 quantity numeric(12,2) not null check(quantity between 0 and 10000),
 checked_at timestamptz not null default now(),
 purchase_fingerprint text not null check(length(purchase_fingerprint)<=20000),
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id) on delete restrict,
 primary key(owner_id,outlet_id)
);
do $$ declare tbl text; begin
 foreach tbl in array array['jw2_detergent_cycles','jw2_detergent_stock'] loop
  execute format('alter table public.%I enable row level security',tbl);
  execute format('revoke all on public.%I from anon, public, authenticated',tbl);
  execute format('grant select, insert, update on public.%I to authenticated',tbl);
  execute format('create policy owner_select on public.%I for select to authenticated using (owner_id=(select auth.uid()))',tbl);
  execute format('create policy owner_insert on public.%I for insert to authenticated with check (owner_id=(select auth.uid()))',tbl);
  execute format('create policy owner_update on public.%I for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()))',tbl);
  execute format('create policy approved_owner_only on public.%I as restrictive for all to authenticated using (exists(select 1 from public.jw2_owner_access where owner_id=(select auth.uid()))) with check (exists(select 1 from public.jw2_owner_access where owner_id=(select auth.uid())))',tbl);
 end loop;
end $$;
