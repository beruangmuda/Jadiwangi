begin;
-- Owner-only report captured inside explicit closing transactions. Do not
-- reconstruct historical names/status from mutable orders; legacy closings remain valid.
create table jwpos_shared.closing_reports(
 outlet_id uuid not null,
 business_date date not null,
 reported_at timestamptz not null,
 actor_id uuid not null references auth.users(id),
 actor_label text not null,
 report jsonb not null check(jsonb_typeof(report)='object'),
 revision integer not null default 1 check(revision>0),
 primary key(outlet_id,business_date),
 foreign key(outlet_id,business_date) references jwpos_shared.closings(outlet_id,business_date) on delete cascade
);
alter table jwpos_shared.closing_reports enable row level security;
revoke all on jwpos_shared.closing_reports from public,anon,authenticated;
-- Publish only the existing owner invalidation pulse, never report/customer payload.
create trigger jwpos_closing_reports_owner_pulse after insert or update on jwpos_shared.closing_reports
 for each row execute function jwpos_shared.pulse_owner();

-- Legacy snapshots can lack dates. Invalid/missing handover timestamps are
-- never invented, and must not prevent closing today's unrelated orders.
create function jwpos_shared.closing_report_timestamp(p_value text) returns timestamptz
language plpgsql stable security invoker set search_path='' as $$
begin
 return nullif(p_value,'')::timestamptz;
exception when data_exception then return null;
end $$;
revoke all on function jwpos_shared.closing_report_timestamp(text) from public,anon,authenticated;

-- Internal only, invoked after existing closing/reclose commands hold the
-- outlet transaction lock. The report can be replaced only by an explicit
-- closing on the SAME server business date, even if monetary totals did not change.
create function jwpos_shared.store_closing_report(p_outlet uuid,p_day date) returns void
language plpgsql security invoker set search_path='' as $$
declare who uuid:=auth.uid();r text;stamp timestamptz:=clock_timestamp();label text;body jsonb;
begin
 r:=jwpos_shared.role_for(p_outlet);
 if who is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if p_day is distinct from ((now() at time zone 'Asia/Jakarta')::date) then raise exception 'CLOSING_DAY_CHANGED';end if;
 if not exists(select 1 from jwpos_shared.closings where outlet_id=p_outlet and business_date=p_day) then raise exception 'CLOSING_REQUIRED';end if;
 label:=jwpos_shared.worker_label(p_outlet,who);
 -- The order cohort is created today. Payment is its confirmed state at this
 -- close, not all cash receipts today. Customer count is distinct normalized
 -- phone internally; absent identifiers are unknown, not fictitious customers.
 -- Handovers are all orders actually handed over today, regardless of order date.
 with orders_today as(
   select id,seq,snapshot s,
    coalesce(snapshot->>'payment'='PAID',false) and coalesce(jwpos_shared.closing_report_timestamp(snapshot->>'paidAt'),stamp)<=stamp as is_paid
   from jwpos_shared.orders where outlet_id=p_outlet and business_date=p_day
    and snapshot->>'status'<>'CANCELLED'
    and coalesce(jwpos_shared.closing_report_timestamp(snapshot->>'createdAt'),'-infinity'::timestamptz)<=stamp
 ), handed_today as(
   select id,snapshot s,jwpos_shared.closing_report_timestamp(snapshot->>'handedAt') handed_at,
    coalesce(snapshot->>'payment'='PAID',false) and coalesce(jwpos_shared.closing_report_timestamp(snapshot->>'paidAt'),stamp)<=stamp as is_paid
   from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'='HANDED_OVER'
    and jwpos_shared.closing_report_timestamp(snapshot->>'handedAt') >= (p_day::timestamp at time zone 'Asia/Jakarta')
    and jwpos_shared.closing_report_timestamp(snapshot->>'handedAt') < ((p_day+1)::timestamp at time zone 'Asia/Jakarta')
    and jwpos_shared.closing_report_timestamp(snapshot->>'handedAt')<=stamp
 )
 select jsonb_build_object(
  'customerCount',case when exists(select 1 from orders_today where nullif(trim(s->>'phone'),'') is null) then null else (select count(distinct nullif(trim(s->>'phone'),'')) from orders_today) end,
  'orderCount',(select count(*) from orders_today),
  'paidCount',(select count(*) from orders_today where is_paid),
  'cashCount',(select count(*) from orders_today where is_paid and s->>'method'='cash'),
  'qrisCount',(select count(*) from orders_today where is_paid and s->>'method' in('qris','transfer')),
  'otherPaidCount',(select count(*) from orders_today where is_paid and coalesce(s->>'method','') not in('cash','qris','transfer')),
  'unpaidCount',(select count(*) from orders_today where not is_paid),
  'unpaid',coalesce((select jsonb_agg(jsonb_build_object('orderId',id,'number',nullif(s->>'number',''),'customer',nullif(s->>'customer','')) order by seq,id) from orders_today where not is_paid),'[]'::jsonb),
  'handoverCount',(select count(*) from handed_today),
  'handovers',coalesce((select jsonb_agg(jsonb_build_object('orderId',id,'number',nullif(s->>'number',''),'customer',nullif(s->>'customer',''),'paid',is_paid,'deliveryMode',case when s->>'deliveryMode' in('none','pickup','delivery','roundtrip') then s->>'deliveryMode' else null end) order by handed_at,id) from handed_today),'[]'::jsonb)
 ) into body;
 insert into jwpos_shared.closing_reports as existing(outlet_id,business_date,reported_at,actor_id,actor_label,report)
 values(p_outlet,p_day,stamp,who,label,body)
 on conflict(outlet_id,business_date) do update set
  reported_at=excluded.reported_at,actor_id=excluded.actor_id,actor_label=excluded.actor_label,report=excluded.report,revision=existing.revision+1
 where existing.report is distinct from excluded.report or existing.actor_id is distinct from excluded.actor_id or existing.actor_label is distinct from excluded.actor_label;
end $$;
revoke all on function jwpos_shared.store_closing_report(uuid,date) from public,anon,authenticated;

-- The previously supported close response is returned unchanged; no data
-- from the report is exposed to employees or appended to shared totals.
create function jwpos_shared.close_with_report(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare response jsonb;d date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if p_data ? 'expectedDay' and (p_data->>'expectedDay') is distinct from d::text then raise exception 'CLOSING_DAY_CHANGED: Hari sudah berganti. Periksa rekap hari ini sebelum closing.';end if;
 response:=jwpos_shared.command(p_outlet,'close',p_data);
 perform jwpos_shared.store_closing_report(p_outlet,d);
 return response;
end $$;
revoke all on function jwpos_shared.close_with_report(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.close_with_report(uuid,jsonb) to authenticated;

-- Admin reconciliation keeps the prior operation/validation and may refresh
-- today's snapshot only. Historical reconciliation never reconstructs names.
create function jwpos_shared.reclose_with_report(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare response jsonb;d date;
begin
 if auth.uid() is null or coalesce(jwpos_shared.role_for(p_outlet),'') not in('owner','super_admin') then raise exception 'FORBIDDEN' using errcode='42501';end if;
 response:=jwpos_shared.admin_action(p_outlet,'reclose',p_data);
 d:=(p_data->>'day')::date;
 if d=(now() at time zone 'Asia/Jakarta')::date then perform jwpos_shared.store_closing_report(p_outlet,d);end if;
 return response;
end $$;
revoke all on function jwpos_shared.reclose_with_report(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.reclose_with_report(uuid,jsonb) to authenticated;

-- Exact current v15/v17-compatible routing, adding only the close route.
create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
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

create or replace function public.jwpos_admin(p_outlet uuid,p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select case when p_action='reclose' then jwpos_shared.reclose_with_report(p_outlet,p_data) else jwpos_shared.admin_action(p_outlet,p_action,p_data) end
$$;
revoke all on function public.jwpos_admin(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_admin(uuid,text,jsonb) to authenticated;

create function jwpos_shared.owner_closing_report(p_outlet uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_day is null or p_day<date '1900-01-01' or p_day>(now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_DATE';end if;
 select report||jsonb_build_object('outletId',outlet_id,'day',business_date,'reportedAt',reported_at,'staffLabel',actor_label,'revision',revision)
 into result from jwpos_shared.closing_reports where outlet_id=p_outlet and business_date=p_day;
 return result; -- null = legacy/missing closure report; never infer historical details.
end $$;
revoke all on function jwpos_shared.owner_closing_report(uuid,date) from public,anon;
grant execute on function jwpos_shared.owner_closing_report(uuid,date) to authenticated;
create function public.jwpos_owner_closing_report(p_outlet uuid,p_day date) returns jsonb
language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_closing_report(p_outlet,p_day)$$;
revoke all on function public.jwpos_owner_closing_report(uuid,date) from public,anon;
grant execute on function public.jwpos_owner_closing_report(uuid,date) to authenticated;
commit;
