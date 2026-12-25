begin;
-- Payment-specific reports show only confirmed payments received in the selected WIB period.
-- The original All/order-date report remains unchanged, including outstanding and petty cash.
create function jwpos_shared.owner_payment_period(p_outlet uuid,p_start date,p_end date,p_method text,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; finance jsonb; counts jsonb; page jsonb; note_count bigint;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501'; end if;
 if p_method is null or p_method not in ('cash','qris') or p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 with paid as (
  select id,business_date,snapshot s,(snapshot->>'paidAt')::timestamptz paid_at
  from jwpos_shared.orders
  where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'
  and snapshot->>'payment'='PAID' and snapshot->>'method'=p_method
  and (snapshot->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta')
  and (snapshot->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')
 ), totals as (
  select count(*) n,coalesce(sum((s->>'total')::bigint),0) received,
    coalesce(sum((s->>'total')::bigint) filter(where business_date between p_start and p_end),0) turnover from paid
 ), qty as (select i from paid cross join lateral jsonb_array_elements(s->'items') i),
 chosen as (select * from paid order by paid_at desc,id desc limit 25 offset p_offset),
 note_page as (
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','orderInPeriod',business_date between p_start and p_end,'paidInPeriod',true,'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by paid_at desc,id desc),'[]'::jsonb) notes from chosen
 )
 select jsonb_build_object('turnover',t.turnover,'received',t.received,'outstanding',0,'cash',case when p_method='cash' then t.received else 0 end,'qris',case when p_method='qris' then t.received else 0 end,'pettySpent',0,'payments',t.n),
 jsonb_build_object('orders',t.n,'kg',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='kg'),0),'pcs',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='pcs'),0),'meters',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='m'),0)),t.n,np.notes
 into finance,counts,note_count,page from totals t cross join note_page np;
 return jsonb_build_object('paymentMethod',p_method,'financeTransactions',page,'financeTransactionCount',note_count,'outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),'financial',finance,'counts',counts,'transactions',page,'offset',p_offset);
end $$;
revoke all on function jwpos_shared.owner_payment_period(uuid,date,date,text,integer) from public,anon;
grant execute on function jwpos_shared.owner_payment_period(uuid,date,date,text,integer) to authenticated;
create function public.jwpos_owner_payment_period(p_outlet uuid,p_start date,p_end date,p_method text,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$ select jwpos_shared.owner_payment_period(p_outlet,p_start,p_end,p_method,p_offset) $$;
revoke all on function public.jwpos_owner_payment_period(uuid,date,date,text,integer) from public,anon;
grant execute on function public.jwpos_owner_payment_period(uuid,date,date,text,integer) to authenticated;
commit;
