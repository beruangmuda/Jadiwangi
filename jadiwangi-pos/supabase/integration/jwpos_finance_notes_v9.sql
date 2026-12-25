begin;
-- v9: preserve original order-date list and add a deduplicated order/payment-date finance list. Owner/outlet validation and existing aggregates unchanged.
create or replace function jwpos_shared.owner_period(p_outlet uuid,p_start date,p_end date,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; finance jsonb; counts jsonb; page jsonb; finance_page jsonb; finance_count bigint;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501'; end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD'; end if;
 with ord as(select id,business_date,snapshot s from jwpos_shared.orders where outlet_id=p_outlet and business_date between p_start and p_end and snapshot->>'status'<>'CANCELLED'),
 pay as(select snapshot s from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED' and snapshot->>'payment'='PAID' and (snapshot->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta') and (snapshot->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')),
 qty as(select i from ord cross join lateral jsonb_array_elements(s->'items') i)
 select jsonb_build_object('turnover',coalesce((select sum((s->>'total')::bigint) from ord),0),'outstanding',coalesce((select sum((s->>'total')::bigint) from ord where s->>'payment'<>'PAID'),0),'payments',(select count(*) from pay),'received',coalesce((select sum((s->>'total')::bigint) from pay),0),'cash',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='cash'),0),'qris',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='qris'),0),'pettySpent',coalesce((select sum(amount) from jwpos_shared.expenses where outlet_id=p_outlet and at >= (p_start::timestamp at time zone 'Asia/Jakarta') and at < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')),0)),
 jsonb_build_object('orders',(select count(*) from ord),'kg',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='kg'),0),'pcs',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='pcs'),0),'meters',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='m'),0)) into finance,counts;
 with chosen as(select id,business_date,snapshot s from jwpos_shared.orders where outlet_id=p_outlet and business_date between p_start and p_end and snapshot->>'status'<>'CANCELLED' order by business_date desc,(snapshot->>'createdAt')::timestamptz desc,id desc limit 25 offset p_offset)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by business_date desc,(s->>'createdAt')::timestamptz desc,id desc),'[]'::jsonb) into page from chosen;
 -- Count the union before paging. A note created AND paid in range appears once.
 with matched as (
  select id,business_date,snapshot s,
   business_date between p_start and p_end as ordered_here,
   coalesce(snapshot->>'payment'='PAID' and (snapshot->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta') and (snapshot->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta'),false) as paid_here
  from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'
 ), relevant as (
  select *,greatest(case when ordered_here then (s->>'createdAt')::timestamptz end,case when paid_here then (s->>'paidAt')::timestamptz end) as event_at from matched where ordered_here or paid_here
 ), chosen as (select * from relevant order by event_at desc,id desc limit 25 offset p_offset)
 select (select count(*) from relevant),
 coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','orderInPeriod',ordered_here,'paidInPeriod',paid_here,'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by event_at desc,id desc),'[]'::jsonb)
 into finance_count,finance_page from chosen;
 return jsonb_build_object('financeTransactions',finance_page,'financeTransactionCount',finance_count,'outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),'financial',finance,'counts',counts,'transactions',page,'offset',p_offset);
end $$;
revoke all on function jwpos_shared.owner_period(uuid,date,date,integer) from public,anon;
grant execute on function jwpos_shared.owner_period(uuid,date,date,integer) to authenticated;
commit;
