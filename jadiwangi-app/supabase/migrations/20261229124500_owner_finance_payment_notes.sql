-- v25: dedicated Owner finance screen. Existing POS, Home, and historical report RPCs are unchanged.
-- All monetary summaries stay period-wide; payment methods only filter the note page.
create or replace function jwpos_shared.owner_finance_period(p_outlet uuid,p_start date,p_end date,p_method text,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then
   raise exception 'OWNER_ONLY' using errcode='42501';
 end if;
 if p_method is null or p_method not in ('all','qris','cash','owner_internal')
 or p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today
 or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD'; end if;
 with ord as (
   select id,business_date,snapshot s from jwpos_shared.orders
   where outlet_id=p_outlet and business_date between p_start and p_end and snapshot->>'status'<>'CANCELLED'
 ), paid as (
   select id,business_date,snapshot s,(snapshot->>'paidAt')::timestamptz event_at
   from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'
    and snapshot->>'payment'='PAID' and snapshot->>'method' in ('cash','qris')
    and (snapshot->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta')
    and (snapshot->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')
 ), internal as (
   select id,business_date,s,(s->>'createdAt')::timestamptz event_at from ord
   where s->>'payment'='PAID' and jwpos_shared.is_internal(s)
 ), paid_or_internal as (
   select * from paid union all select * from internal
 ), filtered as (
   select * from paid_or_internal where p_method='all' or s->>'method'=p_method
 ), chosen as (
   select * from filtered order by event_at desc,id desc limit 25 offset p_offset
 ), notes as (
   select coalesce(jsonb_agg(jwpos_shared.shift_note(chosen.id,chosen.s) ||
     jsonb_build_object('orderInPeriod',chosen.business_date between p_start and p_end,
       'paidInPeriod',not jwpos_shared.is_internal(chosen.s),
       'paymentSource',coalesce(lp.payment_source,chosen.s->>'paymentSource'),
       'confirmedBy',sh.actor_label,'cashReceived',lp.cash_received,'cashChange',lp.cash_change) order by chosen.event_at desc,chosen.id desc),'[]'::jsonb) page
   from chosen
   left join jwpos_shared.live_order_payments lp on lp.order_id=chosen.id and lp.outlet_id=p_outlet and lp.method=chosen.s->>'method'
   left join jwpos_shared.shift_events e on e.order_id=chosen.id and e.kind='paid'
   left join jwpos_shared.shifts sh on sh.id=e.shift_id and sh.outlet_id=p_outlet
 ), petty as (
   select coalesce(sum(amount),0) spent,count(*) n from jwpos_shared.expenses
   where outlet_id=p_outlet and at >= (p_start::timestamp at time zone 'Asia/Jakarta')
    and at < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')
 ), totals as (
   select count(*) n, count(*) filter(where s->>'method'='cash') cash_count,
   count(*) filter(where s->>'method'='qris') qris_count,
   coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='cash'),0) cash,
   coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='qris'),0) qris from paid
 ), quantity as (select i from ord cross join lateral jsonb_array_elements(s->'items') i)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),'offset',p_offset,
   'paymentMethod',p_method,'financeTransactionCount',(select count(*) from filtered),'financeTransactions',notes.page,'transactions',notes.page,
   'financial',jsonb_build_object('turnover',coalesce((select sum((s->>'total')::bigint) from ord where not jwpos_shared.is_internal(s)),0),
    'received',t.cash+t.qris,'cash',t.cash,'qris',t.qris,'cashCount',t.cash_count,'qrisCount',t.qris_count,'payments',t.n,
    'outstanding',coalesce((select sum((s->>'total')::bigint) from ord where s->>'payment'<>'PAID' and not jwpos_shared.is_internal(s)),0),
    'ownerInternalCount',(select count(*) from internal),'ownerInternalValue',coalesce((select sum((s->>'total')::bigint) from internal),0),
    'pettySpent',petty.spent,'pettyCount',petty.n),
   'counts',jsonb_build_object('orders',(select count(*) from ord),
    'kg',coalesce((select sum((i->>'actual')::numeric) from quantity where i->>'unit'='kg'),0),
    'pcs',coalesce((select sum((i->>'actual')::numeric) from quantity where i->>'unit'='pcs'),0),
    'meters',coalesce((select sum((i->>'actual')::numeric) from quantity where i->>'unit'='m'),0)))
 into result from totals t cross join notes cross join petty;
 return result;
end $$;
revoke all on function jwpos_shared.owner_finance_period(uuid,date,date,text,integer) from public,anon;
grant execute on function jwpos_shared.owner_finance_period(uuid,date,date,text,integer) to authenticated;
create or replace function public.jwpos_owner_finance_period(p_outlet uuid,p_start date,p_end date,p_method text,p_offset integer default 0)
returns jsonb language sql stable set search_path='' as $$
 select jwpos_shared.owner_finance_period(p_outlet,p_start,p_end,p_method,p_offset)
$$;
revoke all on function public.jwpos_owner_finance_period(uuid,date,date,text,integer) from public,anon;
grant execute on function public.jwpos_owner_finance_period(uuid,date,date,text,integer) to authenticated;
