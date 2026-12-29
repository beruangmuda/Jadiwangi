-- v32: Owner-approved reporting convention: historical payments with missing
-- method/date are classified as Tunai on the note date. Raw archive and actual
-- live payment evidence are not modified. One combined, paged list.
create or replace function jwpos_shared.owner_unified_period(p_outlet uuid,p_start date,p_end date,p_kind text,p_method text,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('finance','transactions') or p_method is null or p_method not in ('all','cash','qris','owner_internal')
 or (p_kind='transactions' and p_method<>'all') or p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today
 or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 with live_all as materialized (
   select id,business_date,snapshot s from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'
 ), live_days as (select distinct business_date from live_all),live_numbers as (select distinct s->>'number' number from live_all),
 ord as materialized (select * from live_all where business_date between p_start and p_end),
 paid as materialized (
   select id,business_date,s,(s->>'paidAt')::timestamptz event_at from live_all
   where s->>'payment'='PAID' and s->>'method' in ('cash','qris') and (s->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta')
    and (s->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')
 ), internal as (
   select id,business_date,s,(s->>'createdAt')::timestamptz event_at from ord where s->>'payment'='PAID' and jwpos_shared.is_internal(s)
 ), arc as materialized (
  select r.*,(created_at at time zone 'Asia/Jakarta')::date as day, d.business_date is null and n.number is null eligible
  from jwpos_shared.historical_receipts r left join live_days d on d.business_date=(r.created_at at time zone 'Asia/Jakarta')::date
  left join live_numbers n on n.number=r.note_no where r.outlet_id=p_outlet and r.created_at>=(p_start::timestamp at time zone 'Asia/Jakarta') and r.created_at<((p_end+1)::timestamp at time zone 'Asia/Jakarta')
   and lower(trim(coalesce(r.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 ), accepted as materialized (select * from arc where eligible),
 live_choice as (
  select id,business_date,s,(s->>'createdAt')::timestamptz event_at,false paid_event from ord where p_kind='transactions'
  union all select id,business_date,s,event_at,true from paid where p_kind='finance' and (p_method='all' or s->>'method'=p_method)
  union all select id,business_date,s,event_at,false from internal where p_kind='finance' and p_method in ('all','owner_internal')
 ), choice as materialized (
  select 'pos:'||id::text key,event_at,'pos'::text source,id,null::date as month,null::int as source_row,business_date,s,paid_event from live_choice
  union all
  select 'archive:'||month::text||':'||source_row::text,created_at,'archive',null::uuid,month,source_row,day,null::jsonb,false from accepted
  where p_kind='transactions' or (p_kind='finance' and p_method in ('all','cash') and paid-change>0)
 ), page as (select * from choice order by event_at desc,key desc limit 25 offset p_offset),
 rendered as (
  select p.event_at,p.key,jsonb_build_object('source','pos','key',p.key,'pos',jwpos_shared.shift_note(p.id,p.s)||
     jsonb_build_object('orderInPeriod',p.business_date between p_start and p_end,'paidInPeriod',p.paid_event,'paymentSource',coalesce(lp.payment_source,p.s->>'paymentSource'),'confirmedBy',sh.actor_label,'cashReceived',lp.cash_received,'cashChange',lp.cash_change)) data
  from page p left join jwpos_shared.live_order_payments lp on lp.order_id=p.id and lp.outlet_id=p_outlet and lp.method=p.s->>'method'
  left join jwpos_shared.shift_events e on e.order_id=p.id and e.kind='paid'
  left join jwpos_shared.shifts sh on sh.id=e.shift_id and sh.outlet_id=p_outlet where p.source='pos'
  union all
  select p.event_at,p.key,jsonb_build_object('source','archive','key',p.key,'archive',jsonb_build_object('key',p.key,'number',r.note_no,'customer',trim(replace(replace(coalesce(r.customer_name,'Nama tidak tercatat'),chr(92)||'n',' '),chr(92)||'r',' ')),'createdAt',r.created_at,'day',r.day,'net',r.billed-coalesce(r.discount,0),'paid',r.paid-r.change,'outstanding',r.outstanding,'status',r.status,'reportMethod',case when r.paid-r.change>0 then 'cash' else null end,'reportDay',r.day))
  from page p join accepted r on r.month=p.month and r.source_row=p.source_row where p.source='archive'
 ), live_qty as (select i from ord cross join lateral jsonb_array_elements(s->'items') i),
 archive_qty as (select i.unit,i.quantity from accepted r join jwpos_shared.historical_receipt_items i on i.outlet_id=p_outlet and i.month=r.month and i.receipt_source_row=r.source_row where lower(trim(coalesce(i.status,''))) not in ('batal','dibatalkan','cancelled','canceled')),
 petty as (select count(*) n,coalesce(sum(amount),0) spent from jwpos_shared.expenses where outlet_id=p_outlet and at >= (p_start::timestamp at time zone 'Asia/Jakarta') and at < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')),
 live_money as (select count(*) n,count(*) filter(where s->>'method'='cash') cn,count(*) filter(where s->>'method'='qris') qn,coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='cash'),0) cash,coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='qris'),0) qris from paid),
 archive_money as (select count(*) n,count(*) filter(where paid-change>0) payments,coalesce(sum(billed-coalesce(discount,0)),0) turnover,coalesce(sum(paid-change),0) paid from accepted)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),'offset',p_offset,'kind',p_kind,'method',p_method,
 'totalNotes',(select count(*) from choice),'archiveCount',a.n,'withheldArchive',(select count(*) from arc where not eligible),'archivePaid',a.paid,
 'financial',jsonb_build_object('turnover',a.turnover+coalesce((select sum((s->>'total')::bigint) from ord where not jwpos_shared.is_internal(s)),0),'received',l.cash+l.qris+a.paid,'cash',l.cash+a.paid,'qris',l.qris,'cashCount',l.cn+a.payments,'qrisCount',l.qn,'payments',l.n+a.payments,'outstanding',coalesce((select sum((s->>'total')::bigint) from ord where s->>'payment'<>'PAID' and not jwpos_shared.is_internal(s)),0),'ownerInternalCount',(select count(*) from internal),'ownerInternalValue',coalesce((select sum((s->>'total')::bigint) from internal),0),'pettySpent',petty.spent,'pettyCount',petty.n),
 'counts',jsonb_build_object('orders',a.n+(select count(*) from ord),'kg',coalesce((select sum((i->>'actual')::numeric) from live_qty where i->>'unit'='kg'),0)+coalesce((select sum(quantity) from archive_qty where lower(unit)='kg'),0),'pcs',coalesce((select sum((i->>'actual')::numeric) from live_qty where i->>'unit'='pcs'),0)+coalesce((select sum(quantity) from archive_qty where lower(unit) in ('satuan','pcs')),0),'meters',coalesce((select sum((i->>'actual')::numeric) from live_qty where i->>'unit'='m'),0)+coalesce((select sum(quantity) from archive_qty where lower(unit)='m'),0)),
 'rows',coalesce((select jsonb_agg(data order by event_at desc,key desc) from rendered),'[]'::jsonb)) into result
 from live_money l cross join archive_money a cross join petty;
 return result;
end $$;
create or replace function public.jwpos_owner_unified_period(p_outlet uuid,p_start date,p_end date,p_kind text,p_method text,p_offset integer default 0)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_unified_period(p_outlet,p_start,p_end,p_kind,p_method,p_offset)$$;
revoke all on function jwpos_shared.owner_unified_period(uuid,date,date,text,text,integer),public.jwpos_owner_unified_period(uuid,date,date,text,text,integer) from public,anon;
grant execute on function jwpos_shared.owner_unified_period(uuid,date,date,text,text,integer),public.jwpos_owner_unified_period(uuid,date,date,text,text,integer) to authenticated;
