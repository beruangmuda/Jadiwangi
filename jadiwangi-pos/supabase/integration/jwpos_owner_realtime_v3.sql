begin;
-- Only an invalidation pulse is published; no order/customer/financial data on this table.
create table public.jwpos_owner_updates(
 outlet_id uuid primary key references public.jw2_outlets(id),
 owner_id uuid not null,
 revision bigint not null default 0 check(revision>=0),
 updated_at timestamptz not null default now(),
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id)
);
alter table public.jwpos_owner_updates enable row level security;
revoke all on public.jwpos_owner_updates from public,anon,authenticated;
grant select on public.jwpos_owner_updates to authenticated;
create policy jwpos_updates_owner_read on public.jwpos_owner_updates for select to authenticated
 using(owner_id=(select auth.uid()) and jwpos_shared.role_for(outlet_id)='owner');
insert into public.jwpos_owner_updates(outlet_id,owner_id)
 select id,owner_id from public.jw2_outlets on conflict(outlet_id) do nothing;
create function jwpos_shared.pulse_owner() returns trigger language plpgsql security definer set search_path='' as $$
declare oid uuid;own uuid;
begin
 oid:=case when TG_OP='DELETE' then OLD.outlet_id else NEW.outlet_id end;
 select owner_id into strict own from public.jw2_outlets where id=oid;
 insert into public.jwpos_owner_updates(outlet_id,owner_id,revision,updated_at) values(oid,own,1,clock_timestamp())
 on conflict(outlet_id) do update set revision=public.jwpos_owner_updates.revision+1,updated_at=excluded.updated_at;
 return null;
end $$;
revoke all on function jwpos_shared.pulse_owner() from public,anon,authenticated;
create trigger jwpos_orders_owner_pulse after insert or update or delete on jwpos_shared.orders for each row execute function jwpos_shared.pulse_owner();
create trigger jwpos_funds_owner_pulse after insert or update or delete on jwpos_shared.funds for each row execute function jwpos_shared.pulse_owner();
create trigger jwpos_expenses_owner_pulse after insert or update or delete on jwpos_shared.expenses for each row execute function jwpos_shared.pulse_owner();
create trigger jwpos_closings_owner_pulse after insert or update or delete on jwpos_shared.closings for each row execute function jwpos_shared.pulse_owner();

create function jwpos_shared.owner_today(p_outlet uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 return jwpos_shared.totals(p_outlet,d)||jsonb_build_object('outletId',p_outlet,'day',d,'checkedAt',now());
end $$;
revoke all on function jwpos_shared.owner_today(uuid) from public,anon;grant execute on function jwpos_shared.owner_today(uuid) to authenticated;
create function public.jwpos_owner_today(p_outlet uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jwpos_shared.owner_today(p_outlet)
$$;
revoke all on function public.jwpos_owner_today(uuid) from public,anon;grant execute on function public.jwpos_owner_today(uuid) to authenticated;
alter publication supabase_realtime add table public.jwpos_owner_updates;
commit;
