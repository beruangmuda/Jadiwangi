-- v26: product frequency and order-time analytics over verified, disjoint POS + receipt archive.
-- Known service aliases are normalized at family level, never by fuzzy customer/receipt identity.
create or replace function jwpos_shared.product_report_label(p_name text,p_unit text,p_archive boolean)
returns text language plpgsql immutable set search_path='' as $$
declare x text:=btrim(regexp_replace(lower(coalesce(p_name,'')),'[[:space:]]+',' ','g')); y text;
begin
 if x='' or x~'^(ongkir|add plastik|tambahan plastik|biaya antar|biaya jemput|det(ter)?tol|softener)( |$)' then return null;end if;
 -- Remove the archive's group prefix before distinguishing wash-only and ironing-only.
 if x like 'kiloan (setrika/cuci/pengeringan saja)%' then x:=btrim(regexp_replace(x,'^kiloan \(setrika/cuci/pengeringan saja\)',''));end if;
 if x~'(^|[^a-z])cks([^a-z]|$)|cuci[ ,]+kering[ ,]+set(e)?rika' then return 'Cuci Kering Setrika';end if;
 if x~'cuci[ ,]+(kering[ ,]+)?lipat|kiloan \(lipat\)' then return 'Cuci Lipat';end if;
 if x~'setrika gantung|seterika gantung' then return 'Setrika Gantung';end if;
 if x~'set(e)?rika satuan' then return 'Setrika Satuan';end if;
 if x~'^set(e)?rika( |$)' and lower(p_unit)='kg' then return 'Setrika';end if;
 if x~'^cuci saja' then return 'Cuci Saja';end if;
 if x~'^bed[[:space:]]*cover' then return 'Bed Cover';end if;
 if x~'^selimut( |$)' then return 'Selimut';end if;
 if x~'^seprei( |$)|^sprei( |$)' then return 'Sprei set';end if;
 if x~'^karpet( |$)' then return 'Karpet';end if;
 if x~'^(gorden|gordyn|hordeng|vitrase)( |/|$)' then return 'Gorden';end if;
 if x~'^(bantal|guling)( |/|$)' then return 'Bantal / Guling';end if;
 if x~'^boneka( |$)' then return 'Boneka';end if;
 if x~'^keset( |$)' then return 'Keset';end if;
 if x~'^sepatu sandal|^sandal( |$)' then return 'Sandal';end if;
 if x~'^sepatu( |$)' then return 'Sepatu';end if;
 if x~'^tas koper|^koper( |$)' then return 'Koper';end if;
 if x~'^tas( |$)' then return 'Tas';end if;
 if x~'^stroller baby car seat|^baby car seat' then return 'Baby Car Seat';end if;
 if x~'^stroller' then return 'Stroller';end if;
 if x~'^kasur' then return 'Kasur';end if;
 if x~'^sajadah mukena|^mukena' then return 'Mukena';end if;
 if x~'^sajadah sarung|^sarung( |$)' and x not like 'sarung mobil%' then return 'Sarung';end if;
 if x~'^sajadah' then return 'Sajadah';end if;
 -- Historical labels that contain alternatives remain combined, not split into guessed items.
 if x~'baju, celana, seragam' then return 'Baju / Celana / Seragam (arsip)';end if;
 if x~'kemeja/kaos' then return 'Kemeja / Kaos (arsip)';end if;
 if x~'jas 1 set/ dress/ toga/ jubah|dress/ toga/ jubah' then return 'Jas / Dress / Toga / Jubah (arsip)';end if;
 y:=btrim(regexp_replace(x,'^(pakaian satuan|jas satuan) ',''));
 if y~'^kebaya( |$)' then return 'Kebaya';end if;
 if y~'^coat( |$)' then return 'Coat';end if;
 if y~'^celana( |$)' then return 'Celana';end if;
 if y~'^rok( |$)' then return 'Rok';end if;
 if y~'^jaket( |$)' then return 'Jaket';end if;
 if y~'^handuk( |$)' then return 'Handuk';end if;
 if y~'^(pakaian )?songket' then return 'Songket';end if;
 if y~'^kemeja( |$)' then return 'Kemeja';end if;
 if y~'^jas( |$)' then return 'Jas';end if;
 if y~'^dress( |$)' then return 'Dress';end if;
 if y~'^selendang( |/|$)' then return 'Selendang';end if;
 -- Exact unknown labels remain separate; do not assume generic "Kiloan Biasa" equals CKS.
 y:=btrim(regexp_replace(y,'([[:space:]·+]+)(dettol|softener|express( 6 jam)?|ekspress|reguler|regular)([[:space:]·+]*|$)',' ','gi'));
 y:=btrim(regexp_replace(y,'[[:space:]·+]+$',''));
 return case when y='' then null else initcap(y)||case when p_archive then ' (arsip)' else '' end end;
end $$;
revoke all on function jwpos_shared.product_report_label(text,text,boolean) from public,anon,authenticated;
create or replace function jwpos_shared.owner_product_period(p_outlet uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; result jsonb; prior_start date; prior_end date;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today then raise exception 'INVALID_PERIOD';end if;
 prior_start:=(p_start-interval '1 year')::date;prior_end:=(p_end-interval '1 year')::date;
 with live as materialized (
   select id,business_date, snapshot s, (snapshot->>'createdAt')::timestamptz created
   from jwpos_shared.orders where outlet_id=p_outlet and business_date<=today and snapshot->>'status'<>'CANCELLED'
 ), legacy as materialized (
   select r.month,r.source_row,r.note_no,r.created_at created,(r.created_at at time zone 'Asia/Jakarta')::date order_day
   from jwpos_shared.historical_receipts r where r.outlet_id=p_outlet and r.created_at is not null
   and (r.created_at at time zone 'Asia/Jakarta')::date<=today
   and lower(btrim(coalesce(r.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 ), live_days as (select distinct business_date from live),
 -- A date with both sources is held aside until reconciled. An exact matching receipt number on the same order_day
 -- is likewise counted from POS only; never guess a join by customer name or payment total.
 withheld as materialized (select l.* from legacy l where exists(select 1 from live_days d where d.business_date=l.order_day) or exists(select 1 from live o where o.s->>'number'=l.note_no)),
 accepted_legacy as materialized (select l.* from legacy l where not exists(select 1 from withheld w where w.month=l.month and w.source_row=l.source_row)),
 headers as materialized (
   select 'pos:'||id::text key,business_date order_day,created,false archive from live
   union all select 'archive:'||month::text||':'||source_row::text,order_day,created,true from accepted_legacy
 ), lines as (
   select 'pos:'||o.id::text key,jwpos_shared.product_report_label(i->>'name',i->>'unit',false) label
   from live o cross join lateral jsonb_array_elements(o.s->'items') i
   union all
   select 'archive:'||r.month::text||':'||r.source_row::text,jwpos_shared.product_report_label(i.service,i.unit,true)
   from accepted_legacy r join jwpos_shared.historical_receipt_items i on i.outlet_id=p_outlet and i.month=r.month and i.receipt_source_row=r.source_row
   where lower(btrim(coalesce(i.status,''))) not in ('batal','dibatalkan','cancelled','canceled')
 ), service_orders as materialized (select distinct h.key,h.order_day,l.label from lines l join headers h on h.key=l.key where l.label is not null),
 totals as (
   select label,count(*) lifetime,count(*) filter(where order_day between p_start and p_end) period,
   count(*) filter(where order_day between prior_start and prior_end) prior from service_orders group by label
 ), selected as (select * from totals where period>0 order by period desc,label limit 50),
 overall as (select * from totals order by lifetime desc,label limit 50),
 period_headers as (select * from headers where order_day between p_start and p_end),
 weekdays as (select extract(isodow from order_day)::int slot,count(*) n from period_headers group by 1),
 hours as (select extract(hour from created at time zone 'Asia/Jakarta')::int slot,count(*) n from period_headers where created is not null group by 1)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),
  'periodOrders',(select count(*) from period_headers),'lifetimeOrders',(select count(*) from headers),
  'periodArchive',(select count(*) from period_headers where archive),'periodPos',(select count(*) from period_headers where not archive),
  'lifetimeArchive',(select count(*) from accepted_legacy),'lifetimePos',(select count(*) from live),
  'withheldPeriod',(select count(*) from withheld where order_day between p_start and p_end),'withheldLifetime',(select count(*) from withheld),
  'firstDate',(select min(order_day) from headers),'lastDate',(select max(order_day) from headers),
  'unknownTime',(select count(*) from period_headers where created is null),
  'priorAvailable',exists(select 1 from headers where order_day between prior_start and prior_end) and not exists(select 1 from withheld where order_day between prior_start and prior_end),
  'priorStart',prior_start,'priorEnd',prior_end,
  'period',coalesce((select jsonb_agg(jsonb_build_object('label',label,'orders',period,'priorOrders',case when exists(select 1 from headers where order_day between prior_start and prior_end) and not exists(select 1 from withheld where order_day between prior_start and prior_end) then prior else null end) order by period desc,label) from selected),'[]'::jsonb),
  'overall',coalesce((select jsonb_agg(jsonb_build_object('label',label,'orders',lifetime) order by lifetime desc,label) from overall),'[]'::jsonb),
  'weekdays',(select jsonb_agg(jsonb_build_object('slot',g,'orders',coalesce(w.n,0)) order by g) from generate_series(1,7) g left join weekdays w on w.slot=g),
  'hours',(select jsonb_agg(jsonb_build_object('slot',g,'orders',coalesce(h.n,0)) order by g) from generate_series(0,23) g left join hours h on h.slot=g))
 into result;
 return result;
end $$;
revoke all on function jwpos_shared.owner_product_period(uuid,date,date) from public,anon;
grant execute on function jwpos_shared.owner_product_period(uuid,date,date) to authenticated;
create or replace function public.jwpos_owner_product_period(p_outlet uuid,p_start date,p_end date)
returns jsonb language sql stable set search_path='' as $$ select jwpos_shared.owner_product_period(p_outlet,p_start,p_end) $$;
revoke all on function public.jwpos_owner_product_period(uuid,date,date) from public,anon;
grant execute on function public.jwpos_owner_product_period(uuid,date,date) to authenticated;
