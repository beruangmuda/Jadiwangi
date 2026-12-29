-- v27: Owner customer aggregation and lazy, paginated spending receipts.
-- Use existing verified phone-parent relations, never infer identity from a name.
-- Internal helpers are not exposed to app roles.
create or replace function jwpos_shared.customer_report_rows(p_owner uuid,p_outlet uuid,p_phone text)
returns table(receipt_key text,outlet_id uuid,phone text,display_name text,order_day date,created_at timestamptz,spend_day date,paid_at timestamptz,amount bigint,note_total bigint,payment text,method text,source text,held boolean,internal boolean,live_id uuid,archive_month date,archive_row integer,number text)
language sql stable set search_path='' as $$
 with all_live as materialized (
  select o.id,o.outlet_id,o.business_date,o.snapshot s
  from jwpos_shared.orders o join public.jw2_outlets j on j.id=o.outlet_id and j.owner_id=p_owner
  where (p_outlet is null or o.outlet_id=p_outlet) and o.snapshot->>'status'<>'CANCELLED'
   and o.business_date<=(now() at time zone 'Asia/Jakarta')::date
 ), live_days as (select distinct outlet_id,business_date from all_live),
 live_numbers as (select distinct outlet_id,s->>'number' num from all_live),
 live as (
  select 'pos:'||o.id::text receipt_key,o.outlet_id,cp.phone_id phone,o.s->>'customer' display_name,o.business_date order_day,(o.s->>'createdAt')::timestamptz created_at,
   case when lp.method in ('cash','qris') then lp.payment_date end spend_day,
   case when lp.method in ('cash','qris') then lp.confirmed_at end paid_at,
   case when lp.method in ('cash','qris') then lp.amount else 0 end amount,
   (o.s->>'total')::bigint note_total,o.s->>'payment' payment,lp.method,'pos'::text source,false held,
   jwpos_shared.is_internal(o.s) or exists(select 1 from jwpos_shared.owner_internal_contacts x where x.owner_id=p_owner and x.normalized_phone=cp.phone_id and x.active) internal,
   o.id live_id,null::date archive_month,null::integer archive_row,o.s->>'number' number
  from all_live o
  left join jwpos_shared.customer_order_child ch on ch.order_id=o.id and ch.outlet_id=o.outlet_id and ch.owner_id=p_owner
  left join jwpos_shared.customer_phone_parent cp on cp.owner_id=ch.owner_id and cp.phone_id=ch.phone_id
  left join jwpos_shared.live_order_payments lp on lp.order_id=o.id and lp.outlet_id=o.outlet_id and lp.owner_id=p_owner
  where p_phone is null or cp.phone_id=p_phone
 ), archived as (
  select 'archive:'||r.outlet_id::text||':'||r.month::text||':'||r.source_row::text receipt_key,r.outlet_id,cp.phone_id phone,r.customer_name display_name,
   (r.created_at at time zone 'Asia/Jakarta')::date order_day,r.created_at,
   (r.created_at at time zone 'Asia/Jakarta')::date spend_day,null::timestamptz paid_at,
   (r.paid-r.change)::bigint amount,(r.billed-coalesce(r.discount,0))::bigint note_total,
   case when r.outstanding<=0 then 'PAID' else 'UNPAID' end payment,null::text method,'archive'::text source,
   (d.outlet_id is not null or nn.outlet_id is not null) held,
   exists(select 1 from jwpos_shared.owner_internal_contacts x where x.owner_id=p_owner and x.normalized_phone=cp.phone_id and x.active) internal,
   null::uuid live_id,r.month archive_month,r.source_row archive_row,r.note_no number
  from jwpos_shared.historical_receipts r
  left join jwpos_shared.customer_phone_parent cp on cp.owner_id=r.owner_id and cp.phone_id=r.phone_id
  left join live_days d on d.outlet_id=r.outlet_id and d.business_date=(r.created_at at time zone 'Asia/Jakarta')::date
  left join live_numbers nn on nn.outlet_id=r.outlet_id and nn.num=r.note_no
  where r.owner_id=p_owner and (p_outlet is null or r.outlet_id=p_outlet) and (p_phone is null or cp.phone_id=p_phone)
   and r.created_at is not null and (r.created_at at time zone 'Asia/Jakarta')::date<=(now() at time zone 'Asia/Jakarta')::date
   and lower(btrim(coalesce(r.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 )
 select * from live union all select * from archived
$$;
revoke all on function jwpos_shared.customer_report_rows(uuid,uuid,text) from public,anon,authenticated;

create or replace function jwpos_shared.owner_customer_period(p_outlet uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own uuid; today date:=(now() at time zone 'Asia/Jakarta')::date; result jsonb; prior_start date;prior_end date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today then raise exception 'INVALID_PERIOD';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 prior_start:=(p_start-interval '1 year')::date;prior_end:=(p_end-interval '1 year')::date;
 with raw as materialized (select * from jwpos_shared.customer_report_rows(own,null,null)),
 valid as materialized (select * from raw where not held and not internal and phone is not null),
 local as materialized (select *,row_number() over(partition by phone order by order_day,created_at nulls last,receipt_key) seq from valid where outlet_id=p_outlet),
 ranks as (
  select phone,(array_agg(nullif(btrim(replace(replace(display_name,chr(92)||'n',' '),chr(92)||'r',' ')), '') order by order_day desc,created_at desc nulls last,receipt_key desc) filter(where nullif(btrim(display_name),'') is not null))[1] label,
   count(*) filter(where order_day between p_start and p_end and seq>1) repeats,
   count(*) filter(where order_day between p_start and p_end) orders,
   coalesce(sum(amount) filter(where spend_day between p_start and p_end and amount<>0),0) spend,
   count(*) filter(where spend_day between p_start and p_end and amount<>0) pay_count,
   coalesce(sum(amount) filter(where spend_day between prior_start and prior_end and amount<>0),0) prior_spend
  from local group by phone
 ), loyalty as (
  select v.phone,coalesce(sum(v.amount),0) lifetime_paid,count(*) filter(where v.amount<>0) lifetime_notes
  from valid v where exists(select 1 from jwpos_shared.customer_directory d where d.owner_id=own and d.outlet_id=p_outlet and d.phone_normalized=v.phone)
  group by v.phone having sum(v.amount)>10000000
 ), repeat_ranking as (
  select r.*,l.lifetime_paid from ranks r left join loyalty l using(phone) where r.repeats>0 order by r.repeats desc,r.orders desc,r.phone limit 50
 ), spend_ranking as (
  select r.*,l.lifetime_paid from ranks r left join loyalty l using(phone) where r.spend>0 order by r.spend desc,r.pay_count desc,r.phone limit 50
 ), loyal_ranking as (
  select l.*,coalesce(r.label,(select nullif(btrim(replace(replace(v.display_name,chr(92)||'n',' '),chr(92)||'r',' ')),'') from valid v where v.phone=l.phone and nullif(btrim(v.display_name),'') is not null order by v.order_day desc,v.created_at desc nulls last,v.receipt_key desc limit 1)) label
  from loyalty l left join ranks r using(phone) order by l.lifetime_paid desc,l.phone limit 100
 ), prior_ok as (select exists(select 1 from local where spend_day between prior_start and prior_end and amount<>0) and not exists(select 1 from raw where outlet_id=p_outlet and held and spend_day between prior_start and prior_end) available)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),
  'withheldPeriod',(select count(*) from raw where outlet_id=p_outlet and held and order_day between p_start and p_end),
  'withheldLifetime',(select count(*) from raw where held),
  'unlinkedPeriod',(select count(*) from raw where outlet_id=p_outlet and not held and not internal and phone is null and order_day between p_start and p_end),
  'loyalCount',(select count(*) from loyalty),'priorAvailable',(select available from prior_ok),
  'repeat',coalesce((select jsonb_agg(jsonb_build_object('key',md5(own::text||':'||phone),'name',coalesce(label,'Pelanggan'),'lastFour',right(phone,4),'orders',orders,'repeatOrders',repeats,'spending',spend,'paidNotes',pay_count,'loyal',lifetime_paid is not null) order by repeats desc,orders desc,phone) from repeat_ranking),'[]'::jsonb),
  'spending',coalesce((select jsonb_agg(jsonb_build_object('key',md5(own::text||':'||phone),'name',coalesce(label,'Pelanggan'),'lastFour',right(phone,4),'orders',orders,'repeatOrders',repeats,'spending',spend,'paidNotes',pay_count,'loyal',lifetime_paid is not null,'priorSpending',case when (select available from prior_ok) then prior_spend else null end) order by spend desc,pay_count desc,phone) from spend_ranking),'[]'::jsonb),
  'loyal',coalesce((select jsonb_agg(jsonb_build_object('key',md5(own::text||':'||phone),'name',coalesce(label,'Pelanggan'),'lastFour',right(phone,4),'spending',lifetime_paid,'paidNotes',lifetime_notes,'loyal',true) order by lifetime_paid desc,phone) from loyal_ranking),'[]'::jsonb))
 into result;
 return result;
end $$;
revoke all on function jwpos_shared.owner_customer_period(uuid,date,date) from public,anon;
grant execute on function jwpos_shared.owner_customer_period(uuid,date,date) to authenticated;

-- Spending notes: calculate the full total server-side, return at most 25 lightweight headers;
-- line items and private QRIS proof are not requested until a specific note is expanded.
create or replace function jwpos_shared.owner_customer_spending_notes(p_outlet uuid,p_key text,p_start date,p_end date,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own uuid; phone text;result jsonb;today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_offset is null or p_offset<0 or p_offset>1000000 or p_key is null or p_key!~'^[0-9a-f]{32}$' then raise exception 'INVALID_PERIOD';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 select p.phone_id into phone from jwpos_shared.customer_phone_parent p where p.owner_id=own and md5(own::text||':'||p.phone_id)=p_key;
 if phone is null then raise exception 'CUSTOMER_NOT_FOUND';end if;
 with paid as materialized (select * from jwpos_shared.customer_report_rows(own,p_outlet,phone) where not held and not internal and spend_day between p_start and p_end and amount<>0),
 chosen as (select * from paid order by spend_day desc,coalesce(paid_at,created_at) desc nulls last,receipt_key desc limit 25 offset p_offset)
 select jsonb_build_object('outletId',p_outlet,'key',p_key,'start',p_start,'end',p_end,'offset',p_offset,'count',(select count(*) from paid),'total',(select coalesce(sum(amount),0) from paid),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('receiptKey',receipt_key,'source',source,'number',number,'createdAt',created_at,'paidAt',paid_at,'spendDay',spend_day,'amount',amount,'noteTotal',note_total,'payment',payment,'method',method) order by spend_day desc,coalesce(paid_at,created_at) desc nulls last,receipt_key desc) from chosen),'[]'::jsonb))
 into result;return result;
end $$;
revoke all on function jwpos_shared.owner_customer_spending_notes(uuid,text,date,date,integer) from public,anon;
grant execute on function jwpos_shared.owner_customer_spending_notes(uuid,text,date,date,integer) to authenticated;

create or replace function jwpos_shared.owner_customer_spending_detail(p_outlet uuid,p_key text,p_receipt text,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own uuid;phone text;r record;items jsonb;source_type text;today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_key is null or p_key!~'^[0-9a-f]{32}$' or p_receipt is null or length(p_receipt)>120 then raise exception 'INVALID_PERIOD';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 select p.phone_id into phone from jwpos_shared.customer_phone_parent p where p.owner_id=own and md5(own::text||':'||p.phone_id)=p_key;
 if phone is null then raise exception 'CUSTOMER_NOT_FOUND';end if;
 select q.* into r from jwpos_shared.customer_report_rows(own,p_outlet,phone) q where not q.held and not q.internal and q.spend_day between p_start and p_end and q.amount<>0 and q.receipt_key=p_receipt;
 if not found then raise exception 'RECEIPT_NOT_FOUND';end if;
 if r.source='pos' then
  select coalesce(jwpos_shared.shift_note(o.id,o.snapshot)->'items','[]'::jsonb),coalesce(lp.payment_source,o.snapshot->>'paymentSource')
  into items,source_type from jwpos_shared.orders o left join jwpos_shared.live_order_payments lp on lp.order_id=o.id and lp.outlet_id=o.outlet_id
  where o.id=r.live_id and o.outlet_id=p_outlet;
 else
  select coalesce(jsonb_agg(jsonb_build_object('label',i.service,'actual',i.quantity,'unit',case i.unit when 'Kg' then 'kg' when 'Satuan' then 'pcs' when 'M' then 'm' else i.unit end,'amount',null,'price',null) order by i.source_row),'[]'::jsonb)
  into items from jwpos_shared.historical_receipt_items i where i.outlet_id=p_outlet and i.month=r.archive_month and i.receipt_source_row=r.archive_row;
 end if;
 return jsonb_build_object('outletId',p_outlet,'key',p_key,'receiptKey',p_receipt,'source',r.source,'number',r.number,'createdAt',r.created_at,'paidAt',r.paid_at,'amount',r.amount,'noteTotal',r.note_total,'payment',r.payment,'method',r.method,'orderId',r.live_id,'paymentSource',source_type,'items',items);
end $$;
revoke all on function jwpos_shared.owner_customer_spending_detail(uuid,text,text,date,date) from public,anon;
grant execute on function jwpos_shared.owner_customer_spending_detail(uuid,text,text,date,date) to authenticated;

create or replace function public.jwpos_owner_customer_period(p_outlet uuid,p_start date,p_end date) returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_customer_period(p_outlet,p_start,p_end)$$;
create or replace function public.jwpos_owner_customer_spending_notes(p_outlet uuid,p_key text,p_start date,p_end date,p_offset integer default 0) returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_customer_spending_notes(p_outlet,p_key,p_start,p_end,p_offset)$$;
create or replace function public.jwpos_owner_customer_spending_detail(p_outlet uuid,p_key text,p_receipt text,p_start date,p_end date) returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_customer_spending_detail(p_outlet,p_key,p_receipt,p_start,p_end)$$;
revoke all on function public.jwpos_owner_customer_period(uuid,date,date) from public,anon;
revoke all on function public.jwpos_owner_customer_spending_notes(uuid,text,date,date,integer) from public,anon;
revoke all on function public.jwpos_owner_customer_spending_detail(uuid,text,text,date,date) from public,anon;
grant execute on function public.jwpos_owner_customer_period(uuid,date,date) to authenticated;
grant execute on function public.jwpos_owner_customer_spending_notes(uuid,text,date,date,integer) to authenticated;
grant execute on function public.jwpos_owner_customer_spending_detail(uuid,text,text,date,date) to authenticated;
