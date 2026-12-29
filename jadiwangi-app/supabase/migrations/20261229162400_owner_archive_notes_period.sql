-- v31: Owner-only receipt archive, no fabricated methods/payment dates/item prices.
-- Exact source identity (outlet, month, source_row). Never combine overlap with POS.
create or replace function jwpos_shared.archive_note_eligible(p_outlet uuid,p_day date,p_number text)
returns boolean language sql stable set search_path='' as $$
 select not exists(select 1 from jwpos_shared.orders p where p.outlet_id=p_outlet and p.snapshot->>'status'<>'CANCELLED'
 and (p.business_date=p_day or p.snapshot->>'number'=p_number))
$$;
revoke all on function jwpos_shared.archive_note_eligible(uuid,date,text) from public,anon,authenticated;
create or replace function jwpos_shared.owner_archive_period(p_outlet uuid,p_start date,p_end date,p_offset integer default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or (p_offset is not null and (p_offset<0 or p_offset>1000000)) then raise exception 'INVALID_PERIOD';end if;
 with live as materialized (select business_date,snapshot->>'number' number from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'),
 live_days as (select distinct business_date from live),live_numbers as (select distinct number from live where number is not null),
 chosen as materialized (
  select r.*,(r.created_at at time zone 'Asia/Jakarta')::date as day,d.business_date is null and n.number is null eligible
  from jwpos_shared.historical_receipts r left join live_days d on d.business_date=(r.created_at at time zone 'Asia/Jakarta')::date left join live_numbers n on n.number=r.note_no where r.outlet_id=p_outlet and
   r.created_at>=(p_start::timestamp at time zone 'Asia/Jakarta') and r.created_at<((p_end+1)::timestamp at time zone 'Asia/Jakarta')
   and lower(trim(coalesce(r.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 ), accepted as materialized (select * from chosen where eligible),
 items as (
  select i.unit,i.quantity from jwpos_shared.historical_receipt_items i join accepted r on i.outlet_id=p_outlet and i.month=r.month and i.receipt_source_row=r.source_row
  where lower(trim(coalesce(i.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 ), months as (
  select to_char(date_trunc('month',day),'YYYY-MM') as m,count(*) filter(where eligible) notes,
    coalesce(sum(billed-coalesce(discount,0)) filter(where eligible),0) turnover,
    coalesce(sum(paid-change) filter(where eligible),0) paid,
    coalesce(sum(outstanding) filter(where eligible),0) outstanding,
    count(*) filter(where not eligible) withheld
  from chosen group by 1
 ), page as (
  select * from accepted where p_offset is not null order by created_at desc,month desc,source_row desc limit 25 offset coalesce(p_offset,0)
 )
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'offset',p_offset,'checkedAt',now(),
  'count',(select count(*) from accepted),'withheld',(select count(*) from chosen where not eligible),
  'turnover',coalesce((select sum(billed-coalesce(discount,0)) from accepted),0),
  'paid',coalesce((select sum(paid-change) from accepted),0),
  'outstanding',coalesce((select sum(outstanding) from accepted),0),
  'kg',coalesce((select sum(quantity) from items where lower(unit)='kg'),0),'pcs',coalesce((select sum(quantity) from items where lower(unit) in('satuan','pcs')),0),'meters',coalesce((select sum(quantity) from items where lower(unit)='m'),0),
  'months',coalesce((select jsonb_agg(jsonb_build_object('month',m,'count',notes,'turnover',turnover,'paid',paid,'outstanding',outstanding,'withheld',withheld) order by m) from months),'[]'::jsonb),
  'reviewedMonths',coalesce((select jsonb_agg(to_char(r.month,'YYYY-MM') order by r.month) from jwpos_shared.cogs_expense_review r where r.outlet_id=p_outlet and r.owner_id=auth.uid() and r.month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date and r.fingerprint=jwpos_shared.cogs_expense_fingerprint(r.owner_id,p_outlet,r.month,least(today,(r.month+interval '1 month - 1 day')::date))),'[]'::jsonb),
  'notes',coalesce((select jsonb_agg(jsonb_build_object('key','archive:'||month::text||':'||source_row::text,'number',note_no,
    'customer',trim(replace(replace(coalesce(customer_name,'Nama tidak tercatat'),chr(92)||'n',' '),chr(92)||'r',' ')),
    'createdAt',created_at,'day',day,'net',billed-coalesce(discount,0),'paid',paid-change,'outstanding',outstanding,'status',status) order by created_at desc,month desc,source_row desc) from page),'[]'::jsonb)) into result;
 return result;
end $$;
create or replace function public.jwpos_owner_archive_period(p_outlet uuid,p_start date,p_end date,p_offset integer default null)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_archive_period(p_outlet,p_start,p_end,p_offset)$$;
revoke all on function jwpos_shared.owner_archive_period(uuid,date,date,integer),public.jwpos_owner_archive_period(uuid,date,date,integer) from public,anon;
grant execute on function jwpos_shared.owner_archive_period(uuid,date,date,integer),public.jwpos_owner_archive_period(uuid,date,date,integer) to authenticated;

create or replace function jwpos_shared.owner_archive_note_detail(p_outlet uuid,p_start date,p_end date,p_key text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;today date:=(now() at time zone 'Asia/Jakarta')::date; m date; row_id int;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_key is null or p_key!~'^archive:[0-9]{4}-[0-9]{2}-01:[0-9]{1,9}$' then raise exception 'INVALID_PERIOD';end if;
 m:=split_part(p_key,':',2)::date;row_id:=split_part(p_key,':',3)::int;
 select jsonb_build_object('outletId',p_outlet,'key',p_key,'number',r.note_no,'createdAt',r.created_at,
 'billed',r.billed,'discount',coalesce(r.discount,0),'net',r.billed-coalesce(r.discount,0),'paid',r.paid-r.change,'outstanding',r.outstanding,
 'items',coalesce((select jsonb_agg(jsonb_build_object('label',i.service,'quantity',i.quantity,'unit',case lower(i.unit) when 'kg' then 'kg' when 'satuan' then 'pcs' when 'pcs' then 'pcs' when 'm' then 'm' else i.unit end) order by i.source_row)
  from jwpos_shared.historical_receipt_items i where i.outlet_id=p_outlet and i.month=r.month and i.receipt_source_row=r.source_row and lower(trim(coalesce(i.status,''))) not in ('batal','dibatalkan','cancelled','canceled')),'[]'::jsonb)) into result
 from jwpos_shared.historical_receipts r where r.outlet_id=p_outlet and r.month=m and r.source_row=row_id and
 r.created_at>=(p_start::timestamp at time zone 'Asia/Jakarta') and r.created_at<((p_end+1)::timestamp at time zone 'Asia/Jakarta')
 and lower(trim(coalesce(r.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 and jwpos_shared.archive_note_eligible(p_outlet,(r.created_at at time zone 'Asia/Jakarta')::date,r.note_no);
 if result is null then raise exception 'ARCHIVE_NOT_FOUND' using errcode='42501';end if;
 return result;
end $$;
create or replace function public.jwpos_owner_archive_note_detail(p_outlet uuid,p_start date,p_end date,p_key text)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_archive_note_detail(p_outlet,p_start,p_end,p_key)$$;
revoke all on function jwpos_shared.owner_archive_note_detail(uuid,date,date,text),public.jwpos_owner_archive_note_detail(uuid,date,date,text) from public,anon;
grant execute on function jwpos_shared.owner_archive_note_detail(uuid,date,date,text),public.jwpos_owner_archive_note_detail(uuid,date,date,text) to authenticated;
