-- Additive shared POS integration. Apply only AFTER existing Owner and catalog migrations.
-- Does not write to jw2 finance tables; old POS staging migrations are NOT part of this runtime.
begin;
create schema jwpos_shared;
revoke all on schema jwpos_shared from public,anon,authenticated;
grant usage on schema jwpos_shared to authenticated;

create table jwpos_shared.members (
 outlet_id uuid not null references public.jw2_outlets(id),user_id uuid not null references auth.users(id),
 role text not null check(role in('super_admin','pegawai')),active boolean not null default true,
 updated_at timestamptz not null default now(),primary key(outlet_id,user_id)
);
create index members_user_idx on jwpos_shared.members(user_id,outlet_id) where active;
create table jwpos_shared.settings (
 outlet_id uuid primary key references public.jw2_outlets(id), identity jsonb not null default '{}'::jsonb,
 messages jsonb not null default '{}'::jsonb,updated_at timestamptz not null default now()
);
create table jwpos_shared.orders (
 id uuid primary key,outlet_id uuid not null references public.jw2_outlets(id),
 business_date date not null,seq integer not null check(seq>0),snapshot jsonb not null,
 updated_at timestamptz not null default now(),unique(outlet_id,business_date,seq)
);
create index orders_outlet_date_idx on jwpos_shared.orders(outlet_id,business_date);
create table jwpos_shared.funds(
 id uuid primary key,outlet_id uuid not null references public.jw2_outlets(id),amount bigint not null check(amount>0),
 at timestamptz not null default now(),actor uuid not null references auth.users(id)
);
create index funds_outlet_idx on jwpos_shared.funds(outlet_id);
create table jwpos_shared.expenses(
 id uuid primary key,outlet_id uuid not null references public.jw2_outlets(id),amount bigint not null check(amount>0),
 note text not null check(length(trim(note)) between 1 and 500),at timestamptz not null default now(),
 evidence_path text not null unique,evidence_expires_at timestamptz not null,actor uuid not null references auth.users(id)
);
create index expenses_outlet_idx on jwpos_shared.expenses(outlet_id);
create index expenses_expiry_idx on jwpos_shared.expenses(evidence_expires_at);
create table jwpos_shared.closings(
 outlet_id uuid not null references public.jw2_outlets(id),business_date date not null,
 totals jsonb not null,closed_at timestamptz not null,revision integer not null default 1,actor uuid not null references auth.users(id),
 primary key(outlet_id,business_date)
);
create table jwpos_shared.audit(
 id uuid primary key default gen_random_uuid(),outlet_id uuid not null references public.jw2_outlets(id),
 actor uuid not null references auth.users(id),action text not null,record_id uuid,at timestamptz not null default now()
);
create index audit_outlet_at_idx on jwpos_shared.audit(outlet_id,at desc);
do $$ declare t text;begin foreach t in array array['members','settings','orders','funds','expenses','closings','audit'] loop
 execute format('alter table jwpos_shared.%I enable row level security',t);
 execute format('revoke all on jwpos_shared.%I from public,anon,authenticated',t);
end loop;end $$;

-- Never trusts a role supplied by the client or auth user_metadata.
create function jwpos_shared.role_for(p_outlet uuid) returns text language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then null
 when exists(select 1 from public.jw2_outlets o join public.jw2_owner_access a on a.owner_id=o.owner_id where o.id=p_outlet and o.owner_id=auth.uid()) then 'owner'
 else (select m.role from jwpos_shared.members m join public.jw2_outlets o on o.id=m.outlet_id join public.jw2_owner_access a on a.owner_id=o.owner_id where m.outlet_id=p_outlet and m.user_id=auth.uid() and m.active) end
$$;
revoke all on function jwpos_shared.role_for(uuid) from public,anon;grant execute on function jwpos_shared.role_for(uuid) to authenticated;

-- Storage evidence may only be uploaded into the caller's assigned outlet.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('jwpos-shared-evidence','jwpos-shared-evidence',false,2097152,array['image/jpeg']) on conflict(id) do nothing;
create function jwpos_shared.evidence_upload(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select case when p_name~'^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' then
   case when split_part(p_name,'/',1)~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then jwpos_shared.role_for(split_part(p_name,'/',1)::uuid) is not null else false end
 else false end
$$;
create function jwpos_shared.evidence_read(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from jwpos_shared.expenses e where e.evidence_path=p_name and e.evidence_expires_at>now() and jwpos_shared.role_for(e.outlet_id) is not null)
$$;
revoke all on function jwpos_shared.evidence_upload(text),jwpos_shared.evidence_read(text) from public,anon;
grant execute on function jwpos_shared.evidence_upload(text),jwpos_shared.evidence_read(text) to authenticated;
create policy jwpos_shared_photo_upload on storage.objects for insert to authenticated with check(bucket_id='jwpos-shared-evidence' and jwpos_shared.evidence_upload(name));
create policy jwpos_shared_photo_read on storage.objects for select to authenticated using(bucket_id='jwpos-shared-evidence' and jwpos_shared.evidence_read(name));

create function jwpos_shared.balance(p_outlet uuid) returns bigint language sql stable set search_path='' as $$
 select coalesce((select sum(amount) from jwpos_shared.funds where outlet_id=p_outlet),0)-coalesce((select sum(amount) from jwpos_shared.expenses where outlet_id=p_outlet),0)
$$;
revoke all on function jwpos_shared.balance(uuid) from public,anon,authenticated;

create function jwpos_shared.totals(p_outlet uuid,p_day date) returns jsonb language sql stable set search_path='' as $$
 with ord as (select snapshot s from jwpos_shared.orders where outlet_id=p_outlet and business_date=p_day and snapshot->>'status'<>'CANCELLED'),
 qty as (select i from ord cross join lateral jsonb_array_elements(s->'items') i),
 pay as (select snapshot s from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'payment'='PAID' and snapshot->>'status'<>'CANCELLED' and ((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date=p_day)
 select jsonb_build_object('transactions',(select count(*) from ord),'kg',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='kg'),0),
 'pcs',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='pcs'),0),'meters',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='m'),0),
 'pettyBalance',jwpos_shared.balance(p_outlet),'turnover',coalesce((select sum((s->>'total')::bigint) from ord),0),
 'income',coalesce((select sum((s->>'total')::bigint) from pay),0),'cash',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='cash'),0),
 'qris',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='qris'),0),
 'pettySpent',coalesce((select sum(amount) from jwpos_shared.expenses where outlet_id=p_outlet and (at at time zone 'Asia/Jakarta')::date=p_day),0))
$$;
revoke all on function jwpos_shared.totals(uuid,date) from public,anon,authenticated;

create function jwpos_shared.command(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare actor uuid:=auth.uid(); r text; own uuid; oname text; d date:=(now() at time zone 'Asia/Jakarta')::date; ts timestamptz:=now(); oid uuid; old jsonb; item jsonb; svc public.jwpos_service_catalog%rowtype; items jsonb:='[]'; qty numeric; bill numeric; da bigint; sa bigint; line bigint; price bigint; total bigint:=0; mins integer:=0; seq integer; prefix text; mode text; shipping bigint; ident jsonb:='{}'; messages jsonb:='{}'; snap jsonb; nextstage text; route text[]; target text; e jsonb; settings_row jwpos_shared.settings%rowtype; cl jwpos_shared.closings%rowtype; totals jsonb; member_id uuid; member_role text; amount bigint; path text; n text; phone text; event text; expected int;
begin
 if actor is null then raise exception 'LOGIN_REQUIRED' using errcode='42501';end if;
 if p_action='outlets' then return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',jwpos_shared.role_for(o.id)) order by o.name) from public.jw2_outlets o where jwpos_shared.role_for(o.id) is not null),'[]'::jsonb);end if;
 r:=jwpos_shared.role_for(p_outlet);if r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 select owner_id,name into strict own,oname from public.jw2_outlets where id=p_outlet;
 if p_action='get' then
  select * into settings_row from jwpos_shared.settings where outlet_id=p_outlet;
  return jsonb_build_object('role',r,'identity',coalesce(settings_row.identity,'{}'::jsonb),'messages',coalesce(settings_row.messages,'{}'::jsonb),
   'catalog',coalesce((select jsonb_agg(to_jsonb(c)-'owner_id'-'outlet_id'-'source_document'-'source_note'-'imported_at' order by category,item_name,speed) from public.jwpos_service_catalog c where c.owner_id=own and c.outlet_id=p_outlet),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(snapshot order by business_date desc,seq desc) from jwpos_shared.orders where outlet_id=p_outlet),'[]'::jsonb),
   'funds',coalesce((select jsonb_agg(jsonb_build_object('id',id,'outletId',outlet_id,'amount',amount,'source','external','at',at) order by at desc) from jwpos_shared.funds where outlet_id=p_outlet),'[]'::jsonb),
   'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',id,'outletId',outlet_id,'category','Petty Cash','amount',amount,'note',note,'date',((at at time zone 'Asia/Jakarta')::date)::text,'createdAt',at,'status','SUBMITTED','evidence',jsonb_build_object('uri','','storagePath',case when evidence_expires_at>now() then evidence_path else '' end,'capturedAt',at,'expiresAt',evidence_expires_at,'verified',true)) order by at desc) from jwpos_shared.expenses where outlet_id=p_outlet),'[]'::jsonb),
   'closings',coalesce((select jsonb_agg(jsonb_build_object('outletId',outlet_id,'day',business_date,'closedAt',closed_at,'revision',revision,'totals',case when r='pegawai' then totals-'income'-'turnover'-'cash'-'qris'-'pettySpent' else totals end) order by business_date desc) from jwpos_shared.closings where outlet_id=p_outlet),'[]'::jsonb),
   'shifts','[]'::jsonb,
   'members',case when r in('owner','super_admin') then coalesce((select jsonb_agg(jsonb_build_object('userId',m.user_id,'email',u.email,'role',m.role,'active',m.active) order by u.email) from jwpos_shared.members m join auth.users u on u.id=m.user_id where m.outlet_id=p_outlet),'[]'::jsonb) else '[]'::jsonb end,
   'audit',case when r in('owner','super_admin') then coalesce((select jsonb_agg(to_jsonb(a) order by a.at desc) from (select action,record_id,at from jwpos_shared.audit where outlet_id=p_outlet order by at desc limit 30) a),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 if p_action='settings' then
  if r not in('owner','super_admin') then raise exception 'FORBIDDEN' using errcode='42501';end if;
  ident:=coalesce(p_data->'identity','{}'::jsonb);messages:=coalesce(p_data->'messages','{}'::jsonb);
  if jsonb_typeof(ident)<>'object' or jsonb_typeof(messages)<>'object' or length(ident::text)>4000 or length(messages::text)>6000 then raise exception 'INVALID_TEMPLATE';end if;
  if coalesce(ident->>'phone','')<>'' and not (ident->>'phone'~'^(08|628)[0-9]{7,12}$') then raise exception 'INVALID_PHONE';end if;
  if coalesce(messages->>'ownerPhone','')<>'' and not(messages->>'ownerPhone'~'^(08|628)[0-9]{7,12}$') then raise exception 'INVALID_OWNER_PHONE';end if;
  if coalesce((messages->>'promoEnabled')::boolean,false) and length(trim(coalesce(messages->>'promoText','')))=0 then raise exception 'PROMO_REQUIRED';end if;
  insert into jwpos_shared.settings(outlet_id,identity,messages,updated_at) values(p_outlet,ident,messages,ts) on conflict(outlet_id) do update set identity=excluded.identity,messages=excluded.messages,updated_at=excluded.updated_at;
 elsif p_action='member' then
  if r not in('owner','super_admin') then raise exception 'FORBIDDEN' using errcode='42501';end if;
  member_role:=p_data->>'role';if member_role not in('super_admin','pegawai') or (r='super_admin' and member_role<>'pegawai') then raise exception 'ROLE_FORBIDDEN';end if;
  select id into strict member_id from auth.users where lower(email)=lower(trim(p_data->>'email'));
  if member_id=actor or member_id=own then raise exception 'ROLE_FORBIDDEN';end if;
  if r='super_admin' and exists(select 1 from jwpos_shared.members where outlet_id=p_outlet and user_id=member_id and role='super_admin') then raise exception 'ROLE_FORBIDDEN';end if;
  insert into jwpos_shared.members(outlet_id,user_id,role,active,updated_at) values(p_outlet,member_id,member_role,coalesce((p_data->>'active')::boolean,true),ts) on conflict(outlet_id,user_id) do update set role=excluded.role,active=excluded.active,updated_at=excluded.updated_at;oid:=member_id;
 elsif p_action='create' then
  oid:=(p_data->>'id')::uuid;select snapshot into old from jwpos_shared.orders where id=oid and outlet_id=p_outlet;if found then return old;end if;
  n:=trim(coalesce(p_data->>'customer',''));phone:=coalesce(p_data->>'phone','');
  if length(n) not between 1 and 100 or not(phone~'^628[0-9]{7,12}$') or jsonb_typeof(p_data->'items')<>'array' or jsonb_array_length(p_data->'items') not between 1 and 50 then raise exception 'INVALID_ORDER';end if;
  if (select count(distinct i->>'serviceId') from jsonb_array_elements(p_data->'items') i)<>jsonb_array_length(p_data->'items') then raise exception 'DUPLICATE_SERVICE';end if;
  for item in select value from jsonb_array_elements(p_data->'items') loop
   select * into strict svc from public.jwpos_service_catalog where owner_id=own and outlet_id=p_outlet and code=item->>'serviceId' and kind='service';
   qty:=(item->>'actual')::numeric;if qty is null or qty<=0 or qty>10000 or qty<>round(qty,3) or (svc.unit='pcs' and qty<>trunc(qty)) then raise exception 'INVALID_QUANTITY';end if;
   bill:=greatest(qty,coalesce(svc.minimum_quantity,0));da:=0;sa:=0;
   if coalesce((item->>'dettol')::boolean,false) then
    if svc.category='Karpet & Gorden' or svc.unit='m' then raise exception 'ADDON_FORBIDDEN';end if;
    select unit_price into strict da from public.jwpos_service_catalog where owner_id=own and outlet_id=p_outlet and kind='addon' and code=case when svc.unit='kg' then 'dettol-kg' else 'dettol-premium' end;
   end if;
   if coalesce((item->>'softener')::boolean,false) then
    if svc.category='Karpet & Gorden' or svc.unit='m' then raise exception 'ADDON_FORBIDDEN';end if;
    select unit_price into strict sa from public.jwpos_service_catalog where owner_id=own and outlet_id=p_outlet and kind='addon' and code=case when svc.unit='kg' then 'softener-kg' else 'softener-premium' end;
   end if;
   price:=svc.unit_price;line:=round((price+da+sa)*bill);total:=total+line;mins:=greatest(mins,svc.turnaround_minutes);
   items:=items||jsonb_build_array(jsonb_build_object('serviceId',svc.code,'name',(case when svc.category in('Bed Cover','Selimut') then svc.category||' ' else '' end)||svc.item_name||case svc.speed when 'express' then ' · Express 6 Jam' when 'regular' then ' · Regular' else '' end,'unit',svc.unit,'actual',qty,'billable',bill,'price',price,'subtotal',line,'minutes',svc.turnaround_minutes,'speed',svc.speed,'dettol',da>0,'addonPrice',da,'softener',sa>0,'softenerPrice',sa));
  end loop;
  mode:=coalesce(p_data->>'deliveryMode','none');shipping:=case mode when 'none' then 0 when 'pickup' then 5000 when 'delivery' then 5000 when 'roundtrip' then 10000 else -1 end;if shipping<0 then raise exception 'INVALID_DELIVERY';end if;
  total:=total+shipping;
  if (p_data->>'total')::bigint is distinct from total then raise exception 'PRICE_CHANGED_REFRESH';end if;
  select coalesce(max(o.seq),0)+1 into seq from jwpos_shared.orders o where o.outlet_id=p_outlet and o.business_date=d;
  prefix:=case lower(regexp_replace(oname,'[[:space:]]+','','g')) when 'pulomas' then 'JWPUL' when 'kalimulya' then 'JWKAL' when 'ujungberung' then 'JWUBE' else null end;
  if prefix is null then raise exception 'OUTLET_CODE_REQUIRED';end if;
  select * into settings_row from jwpos_shared.settings where outlet_id=p_outlet;
  snap:=jsonb_build_object('id',oid,'outletId',p_outlet,'number',prefix||'/'||to_char(d,'YYYYMMDD')||'/'||lpad(seq::text,greatest(3,length(seq::text)),'0'),'customer',n,'phone',phone,'consent',coalesce((p_data->>'consent')::boolean,false),'marketingConsent',coalesce((p_data->>'consent')::boolean,false) and coalesce((p_data->>'marketingConsent')::boolean,false),'items',items,'total',total,'createdAt',ts,'dueAt',ts+make_interval(mins=>mins),'deliveryMode',mode,'shippingFee',shipping,'status','RECEIVED','payment','UNPAID','method',null,'notices','[]'::jsonb,'notes',left(coalesce(p_data->>'notes',''),500),'rowVersion',1,'receiptIdentity',coalesce(settings_row.identity,'{}'::jsonb),'messageSettings',coalesce(settings_row.messages,'{}'::jsonb));
  insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values(oid,p_outlet,d,seq,snap);
 elsif p_action='order' then
  oid:=(p_data->>'id')::uuid;select snapshot into strict old from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
  expected:=(p_data->>'rowVersion')::integer;if expected is distinct from (old->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
  if old->>'status'='CANCELLED' then raise exception 'ORDER_CANCELLED';end if;
  snap:=old;target:=p_data->>'status';
  if p_data->>'payment' is distinct from old->>'payment' then
   if p_data->>'payment'='PAID' and p_data->>'method'='cash' and old->>'payment' in('UNPAID','FAILED','EXPIRED') and old->>'status'<>'HANDED_OVER' then if (p_data->>'cashReceived')::bigint is null or (p_data->>'cashReceived')::bigint<(old->>'total')::bigint then raise exception 'INSUFFICIENT_CASH';end if; snap:=snap||jsonb_build_object('payment','PAID','method','cash','paidAt',ts,'cashReceived',(p_data->>'cashReceived')::bigint);
   else raise exception 'QRIS_NOT_VERIFIED';end if;
  end if;
  if coalesce((p_data->>'paymentDeferred')::boolean,false) and not coalesce((old->>'paymentDeferred')::boolean,false) then
   if old->>'status'<>'RECEIVED' or old->>'payment'<>'UNPAID' then raise exception 'INVALID_DEFER';end if;snap:=snap||jsonb_build_object('paymentDeferred',true);
  end if;
  if target is distinct from old->>'status' or p_data->>'stage' is distinct from old->>'stage' then
   if target='HANDED_OVER' and old->>'status'='READY' and snap->>'payment'='PAID' then snap:=snap||jsonb_build_object('status','HANDED_OVER','handedAt',ts);
   elsif old->>'status' in('RECEIVED','IN_PROGRESS') then
    route:=array[]::text[];
    if exists(select 1 from jsonb_array_elements(old->'items') i where i->>'serviceId' not like 'setrika-%') then route:=route||array['WASHING','DRYER'];end if;
    if exists(select 1 from jsonb_array_elements(old->'items') i where i->>'serviceId' not like 'lipat-%') then route:=route||array['IRON_QUEUE'];end if;
    route:=route||array['PACKING','READY'];
    nextstage:=case when old->>'status'='RECEIVED' then route[1] else route[array_position(route,old->>'stage')+1] end;
    if nextstage is null or (p_data->>'stage') is distinct from nextstage or target is distinct from (case when nextstage='READY' then 'READY' else 'IN_PROGRESS' end) then raise exception 'INVALID_STAGE';end if;
    snap:=snap||jsonb_build_object('stage',nextstage,'status',target,'stageHistory',coalesce(snap->'stageHistory','[]'::jsonb)||jsonb_build_array(jsonb_build_object('stage',nextstage,'at',ts)));
    if nextstage='READY' then snap:=snap||jsonb_build_object('readyAt',ts);end if;
   else raise exception 'INVALID_TRANSITION';end if;
  end if;
  -- Only log an opened WhatsApp composer, not "sent" or "delivered".
  for e in select value from jsonb_array_elements(coalesce(p_data->'notices','[]'::jsonb)) loop
   event:=e->>'event';
   if e->>'state'='opened' and event in('receipt','ready','completion','followup') and coalesce((snap->>'consent')::boolean,false)
    and (event='receipt' and (snap->>'payment'='PAID' or coalesce((snap->>'paymentDeferred')::boolean,false)) or event='ready' and snap->>'status'='READY' or event in('completion','followup') and snap->>'status'='HANDED_OVER' and snap->>'payment'='PAID')
    and not exists(select 1 from jsonb_array_elements(coalesce(old->'notices','[]'::jsonb)) x where x->>'event'=event and x->>'at'=e->>'at' and x->>'state'='opened') then
    snap:=jsonb_set(snap,'{notices}',coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(snap->'notices','[]'::jsonb)) x where x->>'event'<>event),'[]'::jsonb)||jsonb_build_array(jsonb_build_object('event',event,'state','opened','at',ts)));
   end if;
  end loop;
  snap:=snap||jsonb_build_object('rowVersion',expected+1);
  update jwpos_shared.orders set snapshot=snap,updated_at=ts where id=oid and outlet_id=p_outlet;
 elsif p_action='fund' then
  if r not in('owner','super_admin') then raise exception 'FORBIDDEN' using errcode='42501';end if;
  oid:=(p_data->>'id')::uuid;amount:=(p_data->>'amount')::bigint;if amount is null or amount<=0 or amount>1000000000 then raise exception 'INVALID_AMOUNT';end if;
  if exists(select 1 from jwpos_shared.funds where id=oid and outlet_id=p_outlet) then return jsonb_build_object('ok',true);end if;
  insert into jwpos_shared.funds(id,outlet_id,amount,actor) values(oid,p_outlet,amount,actor);
 elsif p_action='expense' then
  oid:=(p_data->>'id')::uuid;amount:=(p_data->>'amount')::bigint;n:=trim(coalesce(p_data->>'note',''));path:=p_outlet::text||'/'||oid::text||'.jpg';
  if exists(select 1 from jwpos_shared.expenses where id=oid and outlet_id=p_outlet) then return jsonb_build_object('ok',true);end if;
  if amount is null or amount<=0 or length(n) not between 1 and 500 then raise exception 'INVALID_EXPENSE';end if;
  if amount>jwpos_shared.balance(p_outlet) then raise exception 'INSUFFICIENT_PETTY_CASH';end if;
  if not exists(select 1 from storage.objects where bucket_id='jwpos-shared-evidence' and name=path and owner_id=actor::text) then raise exception 'PHOTO_REQUIRED';end if;
  insert into jwpos_shared.expenses(id,outlet_id,amount,note,evidence_path,evidence_expires_at,actor) values(oid,p_outlet,amount,n,path,ts+interval '2 months',actor);
 elsif p_action='close' then
  totals:=jwpos_shared.totals(p_outlet,d);select * into cl from jwpos_shared.closings where outlet_id=p_outlet and business_date=d;
  if found and cl.totals=totals then return jsonb_build_object('ok',true,'revision',cl.revision);end if;
  insert into jwpos_shared.closings(outlet_id,business_date,totals,closed_at,actor) values(p_outlet,d,totals,ts,actor)
  on conflict(outlet_id,business_date) do update set totals=excluded.totals,closed_at=excluded.closed_at,actor=excluded.actor,revision=jwpos_shared.closings.revision+1;
 else raise exception 'UNKNOWN_ACTION';end if;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id) values(p_outlet,actor,p_action,oid);
 if p_action in('create','order') then return snap;end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function jwpos_shared.command(uuid,text,jsonb) from public,anon;
grant execute on function jwpos_shared.command(uuid,text,jsonb) to authenticated;
-- Public wrapper is invoker, implementation lives in non-exposed schema.
create function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select jwpos_shared.command(p_outlet,p_action,p_data)
$$;
revoke all on function public.jwpos_sync(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_sync(uuid,text,jsonb) to authenticated;
commit;
