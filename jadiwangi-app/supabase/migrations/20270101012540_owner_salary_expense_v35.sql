-- v35: Add Gaji as the eleventh manual expense category. Versioned read RPCs preserve existing APK compatibility.
-- COGS continues to count net payroll slips, not manual Gaji payments, to prevent duplicate labor cost.
-- v29: read-only, invoker/RLS scoped manual expense reporting and spending pattern.
-- No historical edits, no category creation, no joining POS petty cash/top-ups.
create or replace function public.jw2_expense_infer_v2(p_text text)
returns text language plpgsql immutable set search_path='' as $$
declare t text:=lower(trim(regexp_replace(coalesce(p_text,''),'[[:space:]]+',' ','g'))); matches text[]:=array[]::text[];
begin
 if t=any(array['detergen','pewangi','plastik & hanger','dettol','kertas print','air pam','listrik pln','wifi','petty cash','kasbon','gaji']) then
  return (array['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon','Gaji'])[array_position(array['detergen','pewangi','plastik & hanger','dettol','kertas print','air pam','listrik pln','wifi','petty cash','kasbon','gaji'],t)];
 end if;
 if t ~ '\ylistrik[[:space:]]*(dan|&)[[:space:]]*air\y' then return null;end if;
 if t ~ '\y(detergen|deterjen|detergent|sabun (cuci|laundry))\y' then matches:=array_append(matches,'Detergen');end if;
 if t ~ '\y(pewangi|parfum|softener|pelicin|pelembut)\y' then matches:=array_append(matches,'Pewangi');end if;
 if t ~ '\y(plastik|hanger|gantungan( baju)?)\y' then matches:=array_append(matches,'Plastik & Hanger');end if;
 if t ~ '\y(dettol|detol)\y' then matches:=array_append(matches,'Dettol');end if;
 if t ~ '\y(kertas|paper|thermal paper|print paper)\y' then matches:=array_append(matches,'Kertas Print');end if;
 if t ~ '\y(pam|pdam|air pam|tagihan air|air ledeng)\y' then matches:=array_append(matches,'Air PAM');end if;
 if t ~ '\y(listrik|pln|token listrik)\y' then matches:=array_append(matches,'Listrik PLN');end if;
 if t ~ '\y(wifi|wi-fi|wi fi|internet|indihome)\y' then matches:=array_append(matches,'Wifi');end if;
 if t ~ '\y(petty[ -]?cash|kas kecil)\y' then matches:=array_append(matches,'Petty Cash');end if;
 if t ~ '\y(kasbon|kas bon|uang muka gaji|pinjaman pegawai)\y' then matches:=array_append(matches,'Kasbon');end if;
 if regexp_replace(t,'\yuang muka gaji\y','uang muka','g') ~ '\y(gaji|upah|salary|payroll)\y' then matches:=array_append(matches,'Gaji');end if;
 if cardinality(matches)=1 then return matches[1];end if;
 return null;
end $$;
create or replace function public.jw2_expense_category_v2(p_category text,p_note text)
returns text language plpgsql immutable set search_path='' as $$
declare raw text:=lower(trim(regexp_replace(coalesce(p_category,''),'[[:space:]]+',' ','g'))); v text; note text:=lower(coalesce(p_note,''));
begin
 if raw in ('listrik & air','listrik dan air') then v:=public.jw2_expense_infer_v2(p_note);
 elsif raw='pembayaran gaji/kasbon' then
  v:=public.jw2_expense_infer_v2(p_note);
 else v:=coalesce(public.jw2_expense_infer_v2(p_category),public.jw2_expense_infer_v2(p_note));
 end if;
 return coalesce(v,'Perlu pilih kategori');
end $$;
-- Existing index owner_id,outlet_id,business_date supports both windows.
create or replace function public.jw2_expense_report_v2(p_outlet uuid,p_start date,p_end date,p_months integer default 3)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare who uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Jakarta')::date; history_start date; result jsonb;
begin
 if who is null or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_months is null or p_months not in (3,6,12) then raise exception 'INVALID_PERIOD';end if;
 history_start:=(date_trunc('month',p_end)::date - make_interval(months=>p_months-1))::date;
 with all_rows as materialized (
  select business_date,amount,public.jw2_expense_category_v2(category,note) cat from public.jw2_ledger
  where owner_id=who and outlet_id=p_outlet and kind='expense' and business_date between least(p_start,history_start) and p_end
 ), selected as (
  select cat,sum(amount) amount,count(*) n from all_rows where business_date>=p_start group by cat
 ), dates as (
  select cat,business_date,count(*) n,sum(amount) amount from all_rows where business_date>=history_start group by cat,business_date
 ), pattern as (
  select cat,to_char(business_date,'YYYY-MM') as month,sum(amount) amount,sum(n) n,array_agg(extract(day from business_date)::integer order by business_date) days from dates group by cat,to_char(business_date,'YYYY-MM')
 )
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'patternStart',history_start,'months',p_months,'checkedAt',now(),
 'total',coalesce((select sum(amount) from selected),0),'count',coalesce((select sum(n) from selected),0),
 'categories',coalesce((select jsonb_agg(jsonb_build_object('category',cat,'amount',amount,'count',n) order by amount desc,cat) from selected),'[]'::jsonb),
 'pattern',coalesce((select jsonb_agg(jsonb_build_object('category',cat,'month',month,'amount',amount,'count',n,'days',days) order by cat,month) from pattern),'[]'::jsonb)) into result;
 return result;
end $$;
create or replace function public.jw2_expense_report_notes_v2(p_outlet uuid,p_start date,p_end date,p_category text,p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare who uuid:=auth.uid(); result jsonb;
begin
 if who is null or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start>p_end or p_start<date '1900-01-01' or p_end>(now() at time zone 'Asia/Jakarta')::date
 or p_category is null or p_category not in ('Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon','Gaji','Perlu pilih kategori')
 or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 with chosen as materialized (
  select id,business_date,amount,note,category from public.jw2_ledger where owner_id=who and outlet_id=p_outlet and kind='expense'
  and business_date between p_start and p_end and public.jw2_expense_category_v2(category,note)=p_category
 ), page as (select * from chosen order by business_date desc,id desc limit 25 offset p_offset)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'category',p_category,'offset',p_offset,
 'count',(select count(*) from chosen),'total',coalesce((select sum(amount) from chosen),0),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'day',business_date,'amount',amount,'note',note,'originalCategory',category) order by business_date desc,id desc) from page),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.jw2_expense_infer_v2(text),public.jw2_expense_category_v2(text,text),public.jw2_expense_report_v2(uuid,date,date,integer),public.jw2_expense_report_notes_v2(uuid,date,date,text,integer) from public,anon;
grant execute on function public.jw2_expense_infer_v2(text),public.jw2_expense_category_v2(text,text),public.jw2_expense_report_v2(uuid,date,date,integer),public.jw2_expense_report_notes_v2(uuid,date,date,text,integer) to authenticated;
create or replace function jwpos_shared.cogs_cost_category_v2(p_category text,p_note text)
returns text language plpgsql immutable set search_path='' as $$
declare label text:=public.jw2_expense_category_v2(p_category,p_note);
 text_value text:=lower(coalesce(p_category,'')||' '||coalesce(p_note,''));
 raw text:=lower(trim(coalesce(p_category,'')));
begin
 if raw in ('karpet','gorden','karpet & gorden','karpet/gorden','karpet dan gorden') then return 'Subkon Karpet/Gorden';end if;
 if text_value ~ '\y(karpet|gorden|vitrase)\y' and text_value ~ '\y(subkon|subkontrak|subcontract|subcontractor|maklon|outsourcing|outsource)\y' then
  if label in ('Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN') then return 'Perlu pilih kategori';end if;
  return 'Subkon Karpet/Gorden';
 end if;
 if raw in ('listrik & air','listrik dan air') and label='Perlu pilih kategori' then return 'Listrik & air (gabungan)';end if;
 if label in ('Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN') and text_value ~ '\y(karpet|gorden|vitrase)\y' then
  -- A mixed or unclear purchase cannot be assigned to in-house production by guessing.
  return 'Perlu pilih kategori';
 end if;
 return label;
end $$;
revoke all on function jwpos_shared.cogs_cost_category_v2(text,text) from public,anon,authenticated;

create or replace function jwpos_shared.owner_cogs_month_v2(p_outlet uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Jakarta')::date; last_day date; fp text; result jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_month is null or p_month<date '1900-01-01' or extract(day from p_month)<>1 or p_month>today then raise exception 'INVALID_MONTH';end if;
 last_day:=least(today,(p_month+interval '1 month - 1 day')::date);
 fp:=jwpos_shared.cogs_expense_fingerprint(who,p_outlet,p_month,last_day);
 with costs as materialized (
  select jwpos_shared.cogs_cost_category_v2(category,note) cat,business_date,amount
  from public.jw2_ledger where owner_id=who and outlet_id=p_outlet and kind='expense' and business_date between p_month and last_day
 ), cost_groups as (
  select cat, sum(amount) amount,count(*) n,array_agg(distinct extract(day from business_date)::int order by extract(day from business_date)::int) days from costs group by cat
 ), selected as materialized (
  select id,snapshot s,jwpos_shared.is_internal(snapshot) internal
  from jwpos_shared.orders where outlet_id=p_outlet and business_date between p_month and last_day and snapshot->>'status'<>'CANCELLED' and coalesce(snapshot->>'isDraft','false')<>'true'
 ), items as materialized (
  select o.id,o.internal,i->>'unit' unit,
   case when jsonb_typeof(i->'actual')='number' and (i->>'actual')::numeric>0 then (i->>'actual')::numeric end qty,
   case when jsonb_typeof(i->'subtotal')='number' and (i->>'subtotal')::numeric>=0 and trunc((i->>'subtotal')::numeric)=(i->>'subtotal')::numeric then (i->>'subtotal')::numeric end amount
  from selected o cross join lateral jsonb_array_elements(case when jsonb_typeof(o.s->'items')='array' then o.s->'items' else '[]'::jsonb end) i
 ), order_check as (
  select o.id,case when count(i.id)=0 or bool_or(i.qty is null or i.amount is null or i.unit is null or i.unit not in ('kg','pcs','m')) then true
   when jsonb_typeof(o.s->'total') is distinct from 'number' then true
   when o.s ? 'shippingFee' and jsonb_typeof(o.s->'shippingFee') is distinct from 'number' then true
   else sum(i.amount)+coalesce((o.s->>'shippingFee')::numeric,0) <> (o.s->>'total')::numeric end invalid
  from selected o left join items i on i.id=o.id group by o.id,o.s
 ), sales as (
  select unit,coalesce(sum(qty) filter(where not internal),0) qty,coalesce(sum(amount) filter(where not internal),0) amount,
   coalesce(sum(qty) filter(where internal),0) internal_qty from items where unit in ('kg','pcs','m') group by unit
 )
 select jsonb_build_object('outletId',p_outlet,'month',to_char(p_month,'YYYY-MM'),'start',p_month,'end',last_day,'checkedAt',now(),
 'target',coalesce((select target_margin from jwpos_shared.cogs_policy where outlet_id=p_outlet and owner_id=who),50),
 'fingerprint',fp,'expenseReviewed',exists(select 1 from jwpos_shared.cogs_expense_review where outlet_id=p_outlet and owner_id=who and month=p_month and fingerprint=fp),
 'expenseCount',(select count(*) from costs),
 'costs',coalesce((select jsonb_agg(jsonb_build_object('category',cat,'amount',amount,'count',n,'days',days) order by cat) from cost_groups),'[]'::jsonb),
 'payrollComplete',coalesce((select payroll_complete from public.jw2_months where owner_id=who and outlet_id=p_outlet and period=to_char(p_month,'YYYY-MM')),false),
 'payroll',coalesce((select jsonb_agg(detail||jsonb_build_object('id',id) order by employee_key) from public.jw2_payroll where owner_id=who and outlet_id=p_outlet and period=to_char(p_month,'YYYY-MM')),'[]'::jsonb),
 'archivePayroll',(select count(*) from public.jw2_archives a where a.owner_id=who and a.outlet_id=p_outlet and a.period=to_char(p_month,'YYYY-MM') and not exists(select 1 from public.jw2_payroll p where p.owner_id=who and p.outlet_id=p_outlet and p.period=a.period and p.employee_key=a.employee_key)),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('unit',unit,'quantity',qty,'revenue',amount,'internalQuantity',internal_qty) order by unit) from sales),'[]'::jsonb),
 'posOrders',(select count(*) from selected),'invalidOrders',(select count(*) from order_check where invalid),
 'archiveOrders',(select count(*) from jwpos_shared.historical_receipts where outlet_id=p_outlet and created_at>=(p_month::timestamp at time zone 'Asia/Jakarta') and created_at<((last_day+1)::timestamp at time zone 'Asia/Jakarta')),
 'legacyIncome',exists(select 1 from public.jw2_ledger where owner_id=who and outlet_id=p_outlet and kind='income' and business_date between p_month and last_day),
 'historicalSummary',exists(select 1 from public.jw2_monthly_summary where owner_id=who and outlet_id=p_outlet and period=to_char(p_month,'YYYY-MM')),
 'firstPosDay',(select min(business_date) from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED')) into result;
 return result;
end $$;
create or replace function public.jwpos_owner_cogs_month_v2(p_outlet uuid,p_month date)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_cogs_month_v2(p_outlet,p_month)$$;


revoke all on function jwpos_shared.owner_cogs_month_v2(uuid,date),public.jwpos_owner_cogs_month_v2(uuid,date) from public,anon;
grant execute on function jwpos_shared.owner_cogs_month_v2(uuid,date),public.jwpos_owner_cogs_month_v2(uuid,date) to authenticated;
