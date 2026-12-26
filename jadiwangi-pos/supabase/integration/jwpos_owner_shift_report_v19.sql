begin;
-- Explicit sessions for new clients, independent of existing daily closing.
create table jwpos_shared.shifts(
 id uuid primary key default gen_random_uuid(), outlet_id uuid not null references public.jw2_outlets(id),
 actor_id uuid not null references auth.users(id), actor_label text not null, business_date date not null,
 started_at timestamptz not null, closed_at timestamptz, report jsonb,
 check((closed_at is null)=(report is null)),check(closed_at is null or closed_at>=started_at)
);
create unique index jwpos_one_open_shift on jwpos_shared.shifts(outlet_id,actor_id,business_date) where closed_at is null;
create index jwpos_shift_day_idx on jwpos_shared.shifts(outlet_id,business_date,started_at);
create table jwpos_shared.shift_events(
 shift_id uuid not null references jwpos_shared.shifts(id) on delete cascade, order_id uuid not null,
 kind text not null check(kind in('created','paid','handed')), happened_at timestamptz not null,
 payload jsonb not null, primary key(order_id,kind)
);
create index jwpos_shift_event_idx on jwpos_shared.shift_events(shift_id,kind,happened_at);
alter table jwpos_shared.shifts enable row level security;
alter table jwpos_shared.shift_events enable row level security;
revoke all on jwpos_shared.shifts,jwpos_shared.shift_events from public,anon,authenticated;
create trigger jwpos_shift_owner_pulse after insert or update on jwpos_shared.shifts for each row execute function jwpos_shared.pulse_owner();
-- Same Nota projection as v9; no phone, receipt settings, evidence path, or
-- consent/marketing payload. A paid static QRIS note can invoke the existing
-- private, owner-only proof RPC with its order id; expiry/RLS stays enforced.
create function jwpos_shared.shift_note(p_id uuid,s jsonb) returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('id',p_id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt',
 'paidAt',s->>'paidAt','handedAt',s->>'handedAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,
 'method',s->>'method','paymentSource',s->>'paymentSource',
 'paymentTiming',case when s->>'payment' is distinct from 'PAID' or s->>'paidAt' is null then null
  when s->>'readyAt' is not null and (s->>'paidAt')::timestamptz >= (s->>'readyAt')::timestamptz then 'pickup'
  when coalesce((s->>'paymentDeferred')::boolean,false) then 'before_pickup'
  else 'upfront' end,
 'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i))
$$;
revoke all on function jwpos_shared.shift_note(uuid,jsonb) from public,anon,authenticated;
-- Capture verified transitions only. Draft quote subtransactions roll back
-- temporary inserts. Legacy clients with no explicitly started shift are not
-- retroactively attributed. One event per order/kind stops duplicate retries.
create function jwpos_shared.capture_shift_event() returns trigger language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); sid uuid; stamp timestamptz:=clock_timestamp(); d date:=(now() at time zone 'Asia/Jakarta')::date; prev jsonb; ref jsonb;
begin
 if who is null then return new;end if;
 if tg_op='UPDATE' then prev:=old.snapshot;else prev:='{}'::jsonb;end if;
 select id into sid from jwpos_shared.shifts where outlet_id=new.outlet_id and actor_id=who and business_date=d and closed_at is null;
 if sid is null then return new;end if;
 if tg_op='INSERT' then insert into jwpos_shared.shift_events values(sid,new.id,'created',stamp,'{}') on conflict do nothing;end if;
 if new.snapshot->>'payment'='PAID' and prev->>'payment' is distinct from 'PAID' then
  insert into jwpos_shared.shift_events values(sid,new.id,'paid',stamp,jsonb_build_object('amount',(new.snapshot->>'total')::bigint,'method',new.snapshot->>'method','note',jwpos_shared.shift_note(new.id,new.snapshot))) on conflict do nothing;
 end if;
 if new.snapshot->>'status'='HANDED_OVER' and prev->>'status' is distinct from 'HANDED_OVER' and new.snapshot->>'payment'='PAID' then
  insert into jwpos_shared.shift_events values(sid,new.id,'handed',stamp,jwpos_shared.shift_note(new.id,new.snapshot)) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function jwpos_shared.capture_shift_event() from public,anon,authenticated;
create trigger jwpos_shift_event_capture after insert or update of snapshot on jwpos_shared.orders for each row execute function jwpos_shared.capture_shift_event();

create function jwpos_shared.shift_start(p_outlet uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();d date:=(now() at time zone 'Asia/Jakarta')::date;rec jwpos_shared.shifts%rowtype;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select * into rec from jwpos_shared.shifts where outlet_id=p_outlet and actor_id=who and business_date=d and closed_at is null;
 if not found then insert into jwpos_shared.shifts(outlet_id,actor_id,actor_label,business_date,started_at) values(p_outlet,who,jwpos_shared.worker_label(p_outlet,who),d,clock_timestamp()) returning * into rec;end if;
 return jsonb_build_object('shiftId',rec.id,'day',rec.business_date,'startedAt',rec.started_at);
end $$;
-- Only new clients send expectedShiftId; old callers continue unchanged.
create function jwpos_shared.require_shift(p_outlet uuid,p_shift uuid,p_day date) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 if p_day is distinct from ((now() at time zone 'Asia/Jakarta')::date) then raise exception 'CLOSING_DAY_CHANGED';end if;
 if not exists(select 1 from jwpos_shared.shifts where id=p_shift and outlet_id=p_outlet and actor_id=auth.uid() and business_date=p_day and closed_at is null) then raise exception 'SHIFT_FORBIDDEN' using errcode='42501';end if;
end $$;
create function jwpos_shared.shift_close(p_outlet uuid,p_shift uuid,p_expected_day date) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();d date:=(now() at time zone 'Asia/Jakarta')::date;rec jwpos_shared.shifts%rowtype; stamp timestamptz; body jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select * into rec from jwpos_shared.shifts where id=p_shift and outlet_id=p_outlet and actor_id=who for update;
 if not found then raise exception 'SHIFT_FORBIDDEN' using errcode='42501';end if;
 if p_expected_day is distinct from rec.business_date then raise exception 'CLOSING_DAY_CHANGED';end if;
 if rec.closed_at is not null then return jsonb_build_object('shiftId',rec.id,'day',rec.business_date,'startedAt',rec.started_at,'closedAt',rec.closed_at);end if;
 if rec.business_date<>d then raise exception 'CLOSING_DAY_CHANGED';end if;
 perform jwpos_shared.close_with_report(p_outlet,jsonb_build_object('expectedDay',d::text));
 stamp:=clock_timestamp();
 -- New-order counts use status at this closing. Payment receipts use the
 -- actual payment event, not the order date or handover date.
 with ev as(select * from jwpos_shared.shift_events where shift_id=rec.id),
 created as(select e.order_id,e.happened_at,o.snapshot s from ev e join jwpos_shared.orders o on o.id=e.order_id and o.outlet_id=p_outlet where e.kind='created' and o.snapshot->>'status'<>'CANCELLED'),
 paid as(select e.order_id,e.happened_at,e.payload p,
    exists(select 1 from ev c where c.order_id=e.order_id and c.kind='created') created_here,
    -- Preserve the recorded payment even if a subsequent state changes.
    case when o.snapshot->>'payment'='PAID'
       and (o.snapshot->>'total')::bigint=(e.payload->>'amount')::bigint
       and o.snapshot->>'method' is not distinct from e.payload->>'method'
       and o.snapshot->>'paidAt' is not distinct from e.payload->'note'->>'paidAt'
      then jwpos_shared.shift_note(e.order_id,o.snapshot)
      else e.payload->'note' end note
    from ev e left join jwpos_shared.orders o on o.id=e.order_id and o.outlet_id=p_outlet where e.kind='paid'),
 unpaid as(select order_id,happened_at,s from created where s->>'payment' is distinct from 'PAID'),
 handed as(select payload p,happened_at from ev where kind='handed')
 select jsonb_build_object(
 'orderCount',(select count(*) from created),
 'newPaid',jsonb_build_object(
   'cash',(select count(*) from created where s->>'payment'='PAID' and s->>'method'='cash'),
   'qris',(select count(*) from created where s->>'payment'='PAID' and s->>'method'='qris'),
   'other',(select count(*) from created where s->>'payment'='PAID' and coalesce(s->>'method','') not in('qris','cash'))),
 'totalPayment',coalesce((select sum((p->>'amount')::bigint) from paid),0),
 'cash',coalesce((select sum((p->>'amount')::bigint) from paid where p->>'method'='cash'),0),
 'qris',coalesce((select sum((p->>'amount')::bigint) from paid where p->>'method'='qris'),0),
 'other',coalesce((select sum((p->>'amount')::bigint) from paid where coalesce(p->>'method','') not in('qris','cash')),0),
 'unpaid',coalesce((select jsonb_agg(jwpos_shared.shift_note(order_id,s) order by happened_at desc,order_id) from unpaid),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(note||jsonb_build_object('createdInShift',created_here) order by happened_at desc,order_id) from paid),'[]'::jsonb),
 'handovers',coalesce((select jsonb_agg(p order by happened_at desc,p->>'id') from handed),'[]'::jsonb),
 'pettyBalance',jwpos_shared.balance(p_outlet)) into body;
 update jwpos_shared.shifts set closed_at=stamp,report=body where id=rec.id;
 return jsonb_build_object('shiftId',rec.id,'day',rec.business_date,'startedAt',rec.started_at,'closedAt',stamp);
end $$;
create function jwpos_shared.owner_shift_reports(p_outlet uuid,p_day date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_day is null or p_day<date '1900-01-01' or p_day>(now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_DATE';end if;
 select coalesce(jsonb_agg(jsonb_build_object('shiftId',id,'outletId',outlet_id,'day',business_date,'staffLabel',actor_label,'startedAt',started_at,'closedAt',closed_at,'report',report) order by started_at,id),'[]'::jsonb) into result from jwpos_shared.shifts where outlet_id=p_outlet and business_date=p_day;
 return result;
end $$;
revoke all on function jwpos_shared.shift_start(uuid),jwpos_shared.shift_close(uuid,uuid,date),jwpos_shared.owner_shift_reports(uuid,date),jwpos_shared.require_shift(uuid,uuid,date) from public,anon;
grant execute on function jwpos_shared.shift_start(uuid),jwpos_shared.shift_close(uuid,uuid,date),jwpos_shared.owner_shift_reports(uuid,date),jwpos_shared.require_shift(uuid,uuid,date) to authenticated;
create function public.jwpos_shift_start(p_outlet uuid) returns jsonb language sql security invoker set search_path='' as $$select jwpos_shared.shift_start(p_outlet)$$;
create function public.jwpos_shift_close(p_outlet uuid,p_shift uuid,p_expected_day date) returns jsonb language sql security invoker set search_path='' as $$select jwpos_shared.shift_close(p_outlet,p_shift,p_expected_day)$$;
create function public.jwpos_owner_shift_reports(p_outlet uuid,p_day date) returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_shift_reports(p_outlet,p_day)$$;
revoke all on function public.jwpos_shift_start(uuid),public.jwpos_shift_close(uuid,uuid,date),public.jwpos_owner_shift_reports(uuid,date) from public,anon;
grant execute on function public.jwpos_shift_start(uuid),public.jwpos_shift_close(uuid,uuid,date),public.jwpos_owner_shift_reports(uuid,date) to authenticated;
create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_data ? 'expectedShiftId' and p_action in('create','order','qris_static','checkout_prepare','checkout_finalize','start_ironing','expense') then perform jwpos_shared.require_shift(p_outlet,(p_data->>'expectedShiftId')::uuid,(p_data->>'expectedDay')::date);end if;
 if p_action='close' then return jwpos_shared.close_with_report(p_outlet,p_data);end if;
 if p_action='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
 if p_action='checkout_prepare' then return jwpos_shared.prepare_checkout(p_outlet,p_data);end if;
 if p_action='checkout_drafts' then return jwpos_shared.list_checkout_drafts(p_outlet);end if;
 if p_action='get_with_drafts' then return jwpos_shared.command(p_outlet,'get',p_data)||jsonb_build_object('checkoutDrafts',jwpos_shared.list_checkout_drafts(p_outlet),'currentWorker',jwpos_shared.current_worker(p_outlet));end if;
 if p_action='checkout_finalize' then return jwpos_shared.finalize_checkout(p_outlet,p_data);end if;
 if p_action='order' then return jwpos_shared.order_with_worker(p_outlet,p_data);end if;
 if p_action='start_ironing' then return jwpos_shared.start_ironing(p_outlet,p_data);end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;
revoke all on function public.jwpos_sync(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_sync(uuid,text,jsonb) to authenticated;


commit;
