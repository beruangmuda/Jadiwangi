-- v29: read-only, invoker/RLS scoped manual expense reporting and spending pattern.
-- No historical edits, no category creation, no joining POS petty cash/top-ups.
create or replace function public.jw2_expense_infer(p_text text)
returns text language plpgsql immutable set search_path='' as $$
declare t text:=lower(trim(regexp_replace(coalesce(p_text,''),'[[:space:]]+',' ','g'))); matches text[]:=array[]::text[];
begin
 if t=any(array['detergen','pewangi','plastik & hanger','dettol','kertas print','air pam','listrik pln','wifi','petty cash','kasbon']) then
  return (array['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon'])[array_position(array['detergen','pewangi','plastik & hanger','dettol','kertas print','air pam','listrik pln','wifi','petty cash','kasbon'],t)];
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
 if cardinality(matches)=1 then return matches[1];end if;
 return null;
end $$;
create or replace function public.jw2_expense_category(p_category text,p_note text)
returns text language plpgsql immutable set search_path='' as $$
declare raw text:=lower(trim(regexp_replace(coalesce(p_category,''),'[[:space:]]+',' ','g'))); v text; note text:=lower(coalesce(p_note,''));
begin
 if raw in ('listrik & air','listrik dan air') then v:=public.jw2_expense_infer(p_note);
 elsif raw='pembayaran gaji/kasbon' then
  if note ~ '\y(gaji|upah)\y' and note !~ '\ykasbon\y' then v:=null;else v:=public.jw2_expense_infer(p_note);end if;
 else v:=coalesce(public.jw2_expense_infer(p_category),public.jw2_expense_infer(p_note));
 end if;
 return coalesce(v,'Perlu pilih kategori');
end $$;
-- Existing index owner_id,outlet_id,business_date supports both windows.
create or replace function public.jw2_expense_report(p_outlet uuid,p_start date,p_end date,p_months integer default 3)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare who uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Jakarta')::date; history_start date; result jsonb;
begin
 if who is null or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_months is null or p_months not in (3,6,12) then raise exception 'INVALID_PERIOD';end if;
 history_start:=(date_trunc('month',p_end)::date - make_interval(months=>p_months-1))::date;
 with all_rows as materialized (
  select business_date,amount,public.jw2_expense_category(category,note) cat from public.jw2_ledger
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
create or replace function public.jw2_expense_report_notes(p_outlet uuid,p_start date,p_end date,p_category text,p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare who uuid:=auth.uid(); result jsonb;
begin
 if who is null or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start>p_end or p_start<date '1900-01-01' or p_end>(now() at time zone 'Asia/Jakarta')::date
 or p_category is null or p_category not in ('Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon','Perlu pilih kategori')
 or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 with chosen as materialized (
  select id,business_date,amount,note,category from public.jw2_ledger where owner_id=who and outlet_id=p_outlet and kind='expense'
  and business_date between p_start and p_end and public.jw2_expense_category(category,note)=p_category
 ), page as (select * from chosen order by business_date desc,id desc limit 25 offset p_offset)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'category',p_category,'offset',p_offset,
 'count',(select count(*) from chosen),'total',coalesce((select sum(amount) from chosen),0),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'day',business_date,'amount',amount,'note',note,'originalCategory',category) order by business_date desc,id desc) from page),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.jw2_expense_infer(text),public.jw2_expense_category(text,text),public.jw2_expense_report(uuid,date,date,integer),public.jw2_expense_report_notes(uuid,date,date,text,integer) from public,anon;
grant execute on function public.jw2_expense_infer(text),public.jw2_expense_category(text,text),public.jw2_expense_report(uuid,date,date,integer),public.jw2_expense_report_notes(uuid,date,date,text,integer) to authenticated;
