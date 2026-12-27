-- Owner-only historical receipt analytics, exact phone identity and source row joins.
-- Archived receipts and monthly name aggregates describe the same orders; never sum them.
create function jwpos_shared.owner_archive_summary(p_outlet uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today then raise exception 'INVALID_PERIOD';end if;
 with chosen as materialized (
  select r.* from jwpos_shared.historical_receipts r where r.outlet_id=p_outlet and r.created_at>=(p_start::timestamp at time zone 'Asia/Jakarta') and r.created_at<((p_end+1)::timestamp at time zone 'Asia/Jakarta')
 ), archive_months as (
  select m.month from jwpos_shared.historical_receipt_months m where m.outlet_id=p_outlet and m.month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date
 ), items as materialized (
  select i.* from jwpos_shared.historical_receipt_items i join chosen r on r.outlet_id=i.outlet_id and r.month=i.month and r.source_row=i.receipt_source_row
 ), customers as (
  select phone_id,(array_agg(customer_name order by created_at desc,month desc,source_row desc))[1] as display_name,
  count(*) orders,sum(billed-coalesce(discount,0)) net,sum(paid-change) paid,max(created_at) last_order_at
  from chosen where phone_id is not null group by phone_id
 ), customer_top as (
  select * from customers order by net desc,phone_id limit 50
 ), lifetime as (
  select r.phone_id,sum(r.paid-r.change) paid from jwpos_shared.historical_receipts r where r.outlet_id=p_outlet and r.phone_id is not null group by r.phone_id
 ), products as (
  select service label,case unit when 'Kg' then 'kg' when 'Satuan' then 'pcs' when 'M' then 'm' else unit end unit,sum(quantity) quantity,count(distinct (month,receipt_source_row)) orders
  from items group by service,unit order by count(distinct (month,receipt_source_row)) desc,service,unit limit 50
 ), month_totals as (
  select m.month,count(c.note_no) orders,coalesce(sum(c.billed-coalesce(c.discount,0)),0) net,coalesce(sum(c.paid-c.change),0) received,coalesce(sum(c.outstanding),0) outstanding
  from archive_months m left join chosen c on c.month=m.month group by m.month
 )
 select jsonb_build_object(
  'outletId',p_outlet,'start',p_start,'end',p_end,
  'coverage',(select jsonb_build_object('months',count(*),'firstMonth',min(month),'lastMonth',max(month)) from archive_months),
  'totals',(select jsonb_build_object('orders',count(*),'linkedOrders',count(phone_id),'unlinkedOrders',count(*)-count(phone_id),'customers',count(distinct phone_id),'net',coalesce(sum(billed-coalesce(discount,0)),0),'received',coalesce(sum(paid-change),0),'outstanding',coalesce(sum(outstanding),0),'kg',coalesce((select sum(quantity) from items where unit='Kg'),0),'pcs',coalesce((select sum(quantity) from items where unit='Satuan'),0),'meters',coalesce((select sum(quantity) from items where unit='M'),0)) from chosen),
  'customerStats',(select jsonb_build_object('repeatCustomers',count(*) filter(where orders>=2),'oneTimeCustomers',count(*) filter(where orders=1),'lifetimeLoyalCustomers',(select count(*) from lifetime where paid>10000000)) from customers),
  'topCustomers',(select coalesce(jsonb_agg(jsonb_build_object('phone',phone_id,'name',trim(replace(replace(display_name,chr(92)||'n',' '),chr(92)||'r',' ')),'orders',orders,'net',net,'paid',paid,'lastOrderAt',last_order_at) order by net desc,phone_id),'[]'::jsonb) from customer_top),
  'topProducts',(select coalesce(jsonb_agg(jsonb_build_object('label',label,'unit',unit,'quantity',quantity,'orders',orders) order by orders desc,label,unit),'[]'::jsonb) from products),
  'months',(select coalesce(jsonb_agg(jsonb_build_object('month',month,'orders',orders,'net',net,'received',received,'outstanding',outstanding) order by month),'[]'::jsonb) from month_totals)
 ) into result;
 return result;
end $$;
revoke all on function jwpos_shared.owner_archive_summary(uuid,date,date) from public,anon;
grant execute on function jwpos_shared.owner_archive_summary(uuid,date,date) to authenticated;
create function public.jwpos_owner_archive_summary(p_outlet uuid,p_start date,p_end date)
returns jsonb language sql stable set search_path='' as $$ select jwpos_shared.owner_archive_summary(p_outlet,p_start,p_end) $$;
revoke all on function public.jwpos_owner_archive_summary(uuid,date,date) from public,anon;
grant execute on function public.jwpos_owner_archive_summary(uuid,date,date) to authenticated;
