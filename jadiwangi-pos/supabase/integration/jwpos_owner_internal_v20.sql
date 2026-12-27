begin;
-- v20: Owner household laundry is an internal, non-cash settlement. The
-- label Link Aja is an internal workflow label, not an integration/payment gateway.
-- Register the two approved contacts privately on the live DB at release;
-- never publish their phone numbers in source or mobile bundles.
create table jwpos_shared.owner_internal_contacts(
 owner_id uuid not null references auth.users(id),
 normalized_phone text not null check(normalized_phone~'^628[0-9]{7,12}$'),
 customer_name text not null check(length(trim(customer_name)) between 1 and 100),
 active boolean not null default true,
 primary key(owner_id,normalized_phone)
);
alter table jwpos_shared.owner_internal_contacts enable row level security;
revoke all on jwpos_shared.owner_internal_contacts from public,anon,authenticated;

-- All checks are owner/outlet scoped, exact canonical phone only; no public
-- list or client-trusted flag. Existing receipts keep their original method.
create function jwpos_shared.internal_contact_name(p_outlet uuid,p_phone text) returns text
language sql stable security invoker set search_path='' as $$
 select c.customer_name from jwpos_shared.owner_internal_contacts c
 join public.jw2_outlets o on o.owner_id=c.owner_id
 where o.id=p_outlet and c.active and c.normalized_phone=p_phone
$$;
revoke all on function jwpos_shared.internal_contact_name(uuid,text) from public,anon,authenticated;
create function jwpos_shared.is_internal(s jsonb) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(s->>'method'='owner_internal',false)
$$;
revoke all on function jwpos_shared.is_internal(jsonb) from public,anon,authenticated;
-- Quotes deliberately stay unpaid/draft; on finalize the approved number is
-- checked again, irrespective of any client-provided flag or cached quote.
create function jwpos_shared.internal_quote(p_outlet uuid,s jsonb) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare label text:=jwpos_shared.internal_contact_name(p_outlet,s->>'phone');
begin
 return (s-'paidAt'-'cashReceived'-'evidence'-'paymentSource'-'paymentDeferred'-'ownerInternal')||
 jsonb_build_object('customer',coalesce(label,s->>'customer'),'payment','UNPAID','method',null,'ownerInternal',label is not null);
end $$;
revoke all on function jwpos_shared.internal_quote(uuid,jsonb) from public,anon,authenticated;

create or replace function jwpos_shared.command(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare actor uuid:=auth.uid(); r text; own uuid; oname text; d date:=(now() at time zone 'Asia/Jakarta')::date; ts timestamptz:=now(); oid uuid; old jsonb; item jsonb; svc public.jwpos_service_catalog%rowtype; items jsonb:='[]'; qty numeric; bill numeric; da bigint; sa bigint; line bigint; price bigint; total bigint:=0; mins integer:=0; seq integer; prefix text; mode text; shipping bigint; ident jsonb:='{}'; messages jsonb:='{}'; snap jsonb; nextstage text; route text[]; target text; e jsonb; settings_row jwpos_shared.settings%rowtype; cl jwpos_shared.closings%rowtype; totals jsonb; member_id uuid; member_role text; amount bigint; path text; n text; phone text; event text; expected int; internal_name text;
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
  internal_name:=jwpos_shared.internal_contact_name(p_outlet,phone);
  if internal_name is not null then
   snap:=snap||jsonb_build_object('customer',internal_name,'ownerInternal',true,'payment','PAID','method','owner_internal','paidAt',ts);
  end if;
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

create function jwpos_shared.create_customer_legacy(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if jwpos_shared.internal_contact_name(p_outlet,p_data->>'phone') is not null then raise exception 'OWNER_INTERNAL_REQUIRES_UPDATED_POS';end if;
 return jwpos_shared.command(p_outlet,'create',p_data);
end $$;
revoke all on function jwpos_shared.create_customer_legacy(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.create_customer_legacy(uuid,jsonb) to authenticated;

-- A settled internal receipt cannot be reassigned to another phone (including
-- by an administrative correction); existing normal paid sales are never reclassified.
create function jwpos_shared.guard_internal_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and jwpos_shared.is_internal(old.snapshot) then
  if new.snapshot->>'phone' is distinct from old.snapshot->>'phone' or
     new.snapshot->>'payment' is distinct from 'PAID' or
     new.snapshot->>'method' is distinct from 'owner_internal' or
     new.snapshot->>'ownerInternal' is distinct from 'true' then
   raise exception 'OWNER_INTERNAL_IMMUTABLE';
  end if;
 elsif jwpos_shared.is_internal(new.snapshot) then
  if jwpos_shared.internal_contact_name(new.outlet_id,new.snapshot->>'phone') is null or
    new.snapshot->>'payment' is distinct from 'PAID' or new.snapshot->>'ownerInternal' is distinct from 'true' or
    new.snapshot->>'paidAt' is null or new.snapshot->>'cashReceived' is not null or
    new.snapshot->>'paymentSource' is not null or new.snapshot->>'evidence' is not null then
   raise exception 'OWNER_INTERNAL_FORBIDDEN';
  end if;
 end if;
 return new;
end $$;
revoke all on function jwpos_shared.guard_internal_order() from public,anon,authenticated;
create trigger jwpos_internal_order_guard before insert or update of snapshot on jwpos_shared.orders
 for each row execute function jwpos_shared.guard_internal_order();

create or replace function jwpos_shared.prepare_checkout(p_outlet uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();r text:=jwpos_shared.role_for(p_outlet);oid uuid;result jsonb;draft jwpos_shared.checkout_drafts%rowtype;
begin
 if actor_id is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 oid:=(p_data->>'id')::uuid;if oid is null then raise exception 'INVALID_ORDER';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select snapshot into result from jwpos_shared.orders where id=oid and outlet_id=p_outlet;
 if found then return result;end if;
 select * into draft from jwpos_shared.checkout_drafts where id=oid and outlet_id=p_outlet;
 if found then
  if draft.actor<>actor_id and r not in('owner','super_admin') then raise exception 'DRAFT_FORBIDDEN' using errcode='42501';end if;
  return jwpos_shared.internal_quote(p_outlet,draft.quote)||jsonb_build_object('isDraft',true,'number','Draft pembayaran');
 end if;
 begin
  result:=jwpos_shared.command(p_outlet,'create',p_data);
  raise exception 'ROLLBACK_QUOTE_ONLY' using errcode='JWD01';
 exception when sqlstate 'JWD01' then null;
 end;
 if result is null or result->>'id' is distinct from oid::text or result->>'outletId' is distinct from p_outlet::text then raise exception 'INVALID_ORDER';end if;
 result:=jwpos_shared.internal_quote(p_outlet,result);
 insert into jwpos_shared.checkout_drafts(id,outlet_id,actor,quote) values(oid,p_outlet,actor_id,result);
 return result||jsonb_build_object('isDraft',true,'number','Draft pembayaran');
end $$;

create or replace function jwpos_shared.list_checkout_drafts(p_outlet uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text:=jwpos_shared.role_for(p_outlet);
begin
 if auth.uid() is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jwpos_shared.internal_quote(p_outlet,quote)||jsonb_build_object('isDraft',true,'number','Draft pembayaran') order by prepared_at desc) from jwpos_shared.checkout_drafts where outlet_id=p_outlet and (actor=auth.uid() or r in('owner','super_admin'))),'[]'::jsonb);
end $$;

create or replace function jwpos_shared.finalize_checkout(p_outlet uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();r text:=jwpos_shared.role_for(p_outlet);oid uuid;mode text;draft jwpos_shared.checkout_drafts%rowtype;result jsonb;seqno integer;ts timestamptz:=now();d date:=(now() at time zone 'Asia/Jakarta')::date;prefix text;duration interval;internal_name text;
begin
 if actor_id is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 oid:=(p_data->>'id')::uuid;mode:=p_data->>'mode';
 if oid is null or mode is null or mode not in('cash','qris_static','deferred','owner_internal') then raise exception 'INVALID_CHECKOUT';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select snapshot into result from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
 if found then
  -- Idempotent response after a lost network acknowledgement. Never allow a
  -- retry to switch the payment method or create a second receipt.
  if result->>'status'='CANCELLED' then raise exception 'ORDER_CANCELLED';end if;
  if mode='owner_internal' and jwpos_shared.is_internal(result) and result->>'payment'='PAID' then return result;end if;
  if jwpos_shared.is_internal(result) then raise exception 'OWNER_INTERNAL_ONLY';end if;
  if mode='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
  if mode='cash' and result->>'payment'='PAID' and result->>'method'='cash' and (result->>'cashReceived')::bigint=(p_data->>'cashReceived')::bigint then return result;end if;
  if mode='deferred' and coalesce((result->>'paymentDeferred')::boolean,false) then return result;end if;
  raise exception 'PAYMENT_ALREADY_RECORDED';
 end if;
 select * into strict draft from jwpos_shared.checkout_drafts where id=oid and outlet_id=p_outlet for update;
 if draft.actor<>actor_id and r not in('owner','super_admin') then raise exception 'DRAFT_FORBIDDEN' using errcode='42501';end if;
 if (p_data->>'rowVersion')::integer is distinct from (draft.quote->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
 internal_name:=jwpos_shared.internal_contact_name(p_outlet,draft.quote->>'phone');
 if internal_name is not null and mode<>'owner_internal' then raise exception 'OWNER_INTERNAL_ONLY';end if;
 if internal_name is null and mode='owner_internal' then raise exception 'OWNER_INTERNAL_FORBIDDEN' using errcode='42501';end if;
 draft.quote:=jwpos_shared.internal_quote(p_outlet,draft.quote);
 select coalesce(max(o.seq),0)+1 into seqno from jwpos_shared.orders o where o.outlet_id=p_outlet and o.business_date=d;
 prefix:=split_part(draft.quote->>'number','/',1);
 duration:=(draft.quote->>'dueAt')::timestamptz-(draft.quote->>'createdAt')::timestamptz;
 result:=(draft.quote-'isDraft')||jsonb_build_object('number',prefix||'/'||to_char(d,'YYYYMMDD')||'/'||lpad(seqno::text,greatest(3,length(seqno::text)),'0'),'createdAt',ts,'dueAt',ts+duration);
 if mode='owner_internal' then
  result:=(result-'cashReceived'-'evidence'-'paymentSource'-'paymentDeferred')||jsonb_build_object(
   'customer',internal_name,'ownerInternal',true,'payment','PAID','method','owner_internal','paidAt',ts,'rowVersion',(draft.quote->>'rowVersion')::integer+1);
 end if;
 insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values(oid,p_outlet,d,seqno,result);
 if mode='owner_internal' then null;
 elsif mode='cash' then
  result:=jwpos_shared.command(p_outlet,'order',result||jsonb_build_object('payment','PAID','method','cash','cashReceived',(p_data->>'cashReceived')::bigint));
 elsif mode='qris_static' then
  result:=jwpos_shared.confirm_static_qris(p_outlet,p_data);
 else
  result:=jwpos_shared.command(p_outlet,'order',result||jsonb_build_object('paymentDeferred',true));
 end if;
 delete from jwpos_shared.checkout_drafts where id=oid and outlet_id=p_outlet;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id,details) values(p_outlet,actor_id,'checkout_finalized',oid,jsonb_build_object('mode',mode));
 return result;
end $$;

create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_data ? 'expectedShiftId' and p_action in('create','order','qris_static','checkout_prepare','checkout_finalize','start_ironing','expense') then perform jwpos_shared.require_shift(p_outlet,(p_data->>'expectedShiftId')::uuid,(p_data->>'expectedDay')::date);end if;
 if p_action='close' then return jwpos_shared.close_with_report(p_outlet,p_data);end if;
 if p_action='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
 if p_action='checkout_prepare' then return jwpos_shared.prepare_checkout(p_outlet,p_data);end if;
 if p_action='checkout_drafts' then return jwpos_shared.list_checkout_drafts(p_outlet);end if;
 if p_action='get_with_drafts' then return jwpos_shared.command(p_outlet,'get',p_data)||jsonb_build_object('checkoutDrafts',jwpos_shared.list_checkout_drafts(p_outlet),'currentWorker',jwpos_shared.current_worker(p_outlet));end if;
 if p_action='checkout_finalize' then return jwpos_shared.finalize_checkout(p_outlet,p_data);end if;
 if p_action='order' then return jwpos_shared.order_with_worker(p_outlet,p_data);end if;
 if p_action='start_ironing' then return jwpos_shared.start_ironing(p_outlet,p_data);end if;
 if p_action='create' then return jwpos_shared.create_customer_legacy(p_outlet,p_data);end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;

create or replace function jwpos_shared.totals(p_outlet uuid,p_day date) returns jsonb language sql stable set search_path='' as $$
 with ord as (select snapshot s from jwpos_shared.orders where outlet_id=p_outlet and business_date=p_day and snapshot->>'status'<>'CANCELLED'),
 qty as (select i from ord cross join lateral jsonb_array_elements(s->'items') i),
 pay as (select snapshot s from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'payment'='PAID' and not jwpos_shared.is_internal(snapshot) and snapshot->>'status'<>'CANCELLED' and ((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date=p_day)
 select jsonb_build_object('transactions',(select count(*) from ord),'kg',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='kg'),0),
 'pcs',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='pcs'),0),'meters',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='m'),0),
 'pettyBalance',jwpos_shared.balance(p_outlet),'turnover',coalesce((select sum((s->>'total')::bigint) from ord where not jwpos_shared.is_internal(s)),0),
 'income',coalesce((select sum((s->>'total')::bigint) from pay),0),'cash',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='cash'),0),
 'qris',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='qris'),0),
 'pettySpent',coalesce((select sum(amount) from jwpos_shared.expenses where outlet_id=p_outlet and (at at time zone 'Asia/Jakarta')::date=p_day),0))
$$;

create or replace function jwpos_shared.owner_period(p_outlet uuid,p_start date,p_end date,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; finance jsonb; counts jsonb; page jsonb; finance_page jsonb; finance_count bigint;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501'; end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>today or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD'; end if;
 with ord as(select id,business_date,snapshot s from jwpos_shared.orders where outlet_id=p_outlet and business_date between p_start and p_end and snapshot->>'status'<>'CANCELLED'),
 pay as(select snapshot s from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED' and snapshot->>'payment'='PAID' and not jwpos_shared.is_internal(snapshot) and (snapshot->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta') and (snapshot->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')),
 qty as(select i from ord cross join lateral jsonb_array_elements(s->'items') i)
 select jsonb_build_object('turnover',coalesce((select sum((s->>'total')::bigint) from ord where not jwpos_shared.is_internal(s)),0),'ownerInternalCount',(select count(*) from ord where jwpos_shared.is_internal(s)),'ownerInternalValue',coalesce((select sum((s->>'total')::bigint) from ord where jwpos_shared.is_internal(s)),0),'outstanding',coalesce((select sum((s->>'total')::bigint) from ord where s->>'payment'<>'PAID' and not jwpos_shared.is_internal(s)),0),'payments',(select count(*) from pay),'received',coalesce((select sum((s->>'total')::bigint) from pay),0),'cash',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='cash'),0),'qris',coalesce((select sum((s->>'total')::bigint) from pay where s->>'method'='qris'),0),'pettySpent',coalesce((select sum(amount) from jwpos_shared.expenses where outlet_id=p_outlet and at >= (p_start::timestamp at time zone 'Asia/Jakarta') and at < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')),0)),
 jsonb_build_object('orders',(select count(*) from ord),'kg',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='kg'),0),'pcs',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='pcs'),0),'meters',coalesce((select sum((i->>'actual')::numeric) from qty where i->>'unit'='m'),0)) into finance,counts;
 with chosen as(select id,business_date,snapshot s from jwpos_shared.orders where outlet_id=p_outlet and business_date between p_start and p_end and snapshot->>'status'<>'CANCELLED' order by business_date desc,(snapshot->>'createdAt')::timestamptz desc,id desc limit 25 offset p_offset)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','ownerInternal',jwpos_shared.is_internal(s),'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by business_date desc,(s->>'createdAt')::timestamptz desc,id desc),'[]'::jsonb) into page from chosen;
 -- Count the union before paging. A note created AND paid in range appears once.
 with matched as (
  select id,business_date,snapshot s,
   business_date between p_start and p_end as ordered_here,
   coalesce(snapshot->>'payment'='PAID' and (snapshot->>'paidAt')::timestamptz >= (p_start::timestamp at time zone 'Asia/Jakarta') and (snapshot->>'paidAt')::timestamptz < ((p_end+1)::timestamp at time zone 'Asia/Jakarta'),false) as paid_here
  from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED' and not jwpos_shared.is_internal(snapshot)
 ), relevant as (
  select *,greatest(case when ordered_here then (s->>'createdAt')::timestamptz end,case when paid_here then (s->>'paidAt')::timestamptz end) as event_at from matched where ordered_here or paid_here
 ), chosen as (select * from relevant order by event_at desc,id desc limit 25 offset p_offset)
 select (select count(*) from relevant),
 coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','ownerInternal',jwpos_shared.is_internal(s),'orderInPeriod',ordered_here,'paidInPeriod',paid_here,'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by event_at desc,id desc),'[]'::jsonb)
 into finance_count,finance_page from chosen;
 return jsonb_build_object('financeTransactions',finance_page,'financeTransactionCount',finance_count,'outletId',p_outlet,'start',p_start,'end',p_end,'checkedAt',now(),'financial',finance,'counts',counts,'transactions',page,'offset',p_offset);
end $$;

create or replace function jwpos_shared.owner_report(p_outlet uuid,p_year integer,p_month date,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare day_now date:=(now() at time zone 'Asia/Jakarta')::date; m_start date; m_end date; prev_start date; prev_end date; y_start date; y_end date; first_order date; first_petty date; has_prior_orders boolean; has_prior_paid boolean; annual jsonb; finance jsonb; products jsonb; customers jsonb; transactions jsonb; transaction_count bigint;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_year<1900 or p_year>extract(year from day_now)::int or p_month is null or extract(year from p_month)::int<>p_year or p_month>day_now or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 m_start:=date_trunc('month',p_month)::date;
 m_end:=least((m_start+interval '1 month')::date,day_now+1);
 prev_start:=(m_start-interval '1 year')::date;
 prev_end:=case when m_start=date_trunc('month',day_now)::date then least((prev_start+interval '1 month')::date,prev_start+(m_end-m_start)) else (prev_start+interval '1 month')::date end;
 y_start:=make_date(p_year,1,1);y_end:=make_date(p_year+1,1,1);
 select min(business_date) into first_order from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED';
 select min(d) into first_petty from (select (at at time zone 'Asia/Jakarta')::date d from jwpos_shared.funds where outlet_id=p_outlet union all select (at at time zone 'Asia/Jakarta')::date from jwpos_shared.expenses where outlet_id=p_outlet) p;
 select exists(select 1 from jwpos_shared.orders where outlet_id=p_outlet and business_date>=prev_start and business_date<prev_end and snapshot->>'status'<>'CANCELLED') into has_prior_orders;
 select exists(select 1 from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED' and snapshot->>'payment'='PAID' and not jwpos_shared.is_internal(snapshot) and ((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date>=prev_start and ((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date<prev_end) into has_prior_paid;

 with months as (select g::date start_date,(g+interval '1 month')::date end_date from generate_series(y_start::timestamp,(y_end-interval '1 month')::timestamp,interval '1 month') g where g::date<=day_now),
 o as (select business_date,snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'),
 booked as (select date_trunc('month',business_date)::date period,count(*) orders,coalesce(sum((s->>'total')::bigint) filter(where not jwpos_shared.is_internal(s)),0) turnover,coalesce(sum((s->>'total')::bigint) filter(where s->>'payment'<>'PAID' and not jwpos_shared.is_internal(s)),0) outstanding,count(*) filter(where jwpos_shared.is_internal(s)) internal_count,coalesce(sum((s->>'total')::bigint) filter(where jwpos_shared.is_internal(s)),0) internal_value from o where business_date>=y_start and business_date<y_end group by 1),
 paid as (select date_trunc('month',paid_day)::date period,count(*) payments,sum((s->>'total')::bigint) received,coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='cash'),0) cash,coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='qris'),0) qris from o where s->>'payment'='PAID' and not jwpos_shared.is_internal(s) and paid_day>=y_start and paid_day<y_end group by 1),
 petty as (select date_trunc('month',at at time zone 'Asia/Jakarta')::date period,count(*) n,sum(amount) spent from jwpos_shared.expenses where outlet_id=p_outlet and (at at time zone 'Asia/Jakarta')::date>=y_start and (at at time zone 'Asia/Jakarta')::date<y_end group by 1)
 select coalesce(jsonb_agg(jsonb_build_object('month',to_char(m.start_date,'YYYY-MM'),'orders',coalesce(b.orders,0),'turnover',coalesce(b.turnover,0),'outstanding',coalesce(b.outstanding,0),'ownerInternalCount',coalesce(b.internal_count,0),'ownerInternalValue',coalesce(b.internal_value,0),'payments',coalesce(p.payments,0),'received',coalesce(p.received,0),'cash',coalesce(p.cash,0),'qris',coalesce(p.qris,0),'pettySpent',coalesce(e.spent,0),'pettyCount',coalesce(e.n,0)) order by m.start_date),'[]'::jsonb)
 into annual from months m left join booked b on b.period=m.start_date left join paid p on p.period=m.start_date left join petty e on e.period=m.start_date;
 select value into finance from jsonb_array_elements(annual) where value->>'month'=to_char(m_start,'YYYY-MM');

 -- Product frequency counts distinct orders containing a service (combine regular/Express variants); quantity remains unit-specific.
 with lines as (
 select o.id,o.business_date,regexp_replace(i->>'serviceId','-(reg|exp)$','')||':'||(i->>'unit') k,
 regexp_replace(i->>'name',' · (Express 6 Jam|Regular)$','') label,i->>'unit' unit,(i->>'actual')::numeric qty,case when jwpos_shared.is_internal(o.snapshot) then 0 else (i->>'subtotal')::bigint end amount
 from jwpos_shared.orders o cross join lateral jsonb_array_elements(o.snapshot->'items') i
 where o.outlet_id=p_outlet and o.snapshot->>'status'<>'CANCELLED' and ((o.business_date>=m_start and o.business_date<m_end) or (o.business_date>=prev_start and o.business_date<prev_end))
 ), grouped as (
 select k,max(label) label,max(unit) unit,count(distinct id) filter(where business_date>=m_start and business_date<m_end) current_orders,count(distinct id) filter(where business_date>=prev_start and business_date<prev_end) prior_orders,
 coalesce(sum(qty) filter(where business_date>=m_start and business_date<m_end),0) current_qty,coalesce(sum(amount) filter(where business_date>=m_start and business_date<m_end),0) current_amount
 from lines group by k), ranked as (select * from grouped where current_orders>0 order by current_orders desc,current_amount desc,k limit 10)
 select coalesce(jsonb_agg(jsonb_build_object('key',k,'label',label,'unit',unit,'orders',current_orders,'priorOrders',case when has_prior_orders then prior_orders else null end,'quantity',current_qty,'amount',current_amount) order by current_orders desc,current_amount desc,k),'[]'::jsonb) into products from ranked;

 -- Top spender = actual settled payments by payment date, grouped by normalized phone, not unpaid orders.
 with pay as (select snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'payment'='PAID' and snapshot->>'status'<>'CANCELLED' and not jwpos_shared.is_internal(snapshot)),
 g as (select s->>'phone' phone,(array_agg(s->>'customer' order by (s->>'paidAt')::timestamptz desc) filter(where paid_day>=m_start and paid_day<m_end))[1] name,
 coalesce(sum((s->>'total')::bigint) filter(where paid_day>=m_start and paid_day<m_end),0) current_spend,coalesce(sum((s->>'total')::bigint) filter(where paid_day>=prev_start and paid_day<prev_end),0) prior_spend,
 count(*) filter(where paid_day>=m_start and paid_day<m_end) orders
 from pay where (paid_day>=m_start and paid_day<m_end) or (paid_day>=prev_start and paid_day<prev_end) group by s->>'phone'),
 ranked as (select * from g where current_spend>0 order by current_spend desc,orders desc,phone limit 10)
 select coalesce(jsonb_agg(jsonb_build_object('key',md5(phone),'name',name,'lastFour',right(phone,4),'spend',current_spend,'priorSpend',case when has_prior_paid then prior_spend else null end,'orders',orders) order by current_spend desc,orders desc,phone),'[]'::jsonb) into customers from ranked;

 -- All order/payment records in the selected month (including cancelled records, with status); fixed 25-row page.
 with t as (select id,business_date,snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet),
 chosen as (select * from t where (business_date>=m_start and business_date<m_end) or (paid_day>=m_start and paid_day<m_end))
 select count(*) into transaction_count from chosen;
 with t as (select id,business_date,snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet),
 chosen as (select * from t where (business_date>=m_start and business_date<m_end) or (paid_day>=m_start and paid_day<m_end) order by greatest(business_date,coalesce(paid_day,business_date)) desc,(s->>'createdAt')::timestamptz desc,id desc limit 25 offset p_offset)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','ownerInternal',jwpos_shared.is_internal(s),'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by greatest(business_date,coalesce(paid_day,business_date)) desc,(s->>'createdAt')::timestamptz desc,id desc),'[]'::jsonb) into transactions from chosen;
 return jsonb_build_object('outletId',p_outlet,'year',p_year,'month',to_char(m_start,'YYYY-MM'),'monthEnd',m_end-1,'priorStart',prev_start,'priorEnd',prev_end-1,'checkedAt',now(),'firstOrderDate',first_order,'firstPettyDate',first_petty,'monthly',annual,'financial',finance,'products',products,'customers',customers,'hasPriorOrders',has_prior_orders,'hasPriorPaid',has_prior_paid,'transactions',transactions,'transactionCount',transaction_count,'offset',p_offset);
end $$;

create or replace function jwpos_shared.store_closing_report(p_outlet uuid,p_day date) returns void
language plpgsql security invoker set search_path='' as $$
declare who uuid:=auth.uid();r text;stamp timestamptz:=clock_timestamp();label text;body jsonb;
begin
 r:=jwpos_shared.role_for(p_outlet);
 if who is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if p_day is distinct from ((now() at time zone 'Asia/Jakarta')::date) then raise exception 'CLOSING_DAY_CHANGED';end if;
 if not exists(select 1 from jwpos_shared.closings where outlet_id=p_outlet and business_date=p_day) then raise exception 'CLOSING_REQUIRED';end if;
 label:=jwpos_shared.worker_label(p_outlet,who);
 -- The order cohort is created today. Payment is its confirmed state at this
 -- close, not all cash receipts today. Customer count is distinct normalized
 -- phone internally; absent identifiers are unknown, not fictitious customers.
 -- Handovers are all orders actually handed over today, regardless of order date.
 with orders_today as(
   select id,seq,snapshot s,
    coalesce(snapshot->>'payment'='PAID',false) and coalesce(jwpos_shared.closing_report_timestamp(snapshot->>'paidAt'),stamp)<=stamp as is_paid
   from jwpos_shared.orders where outlet_id=p_outlet and business_date=p_day
    and snapshot->>'status'<>'CANCELLED'
    and coalesce(jwpos_shared.closing_report_timestamp(snapshot->>'createdAt'),'-infinity'::timestamptz)<=stamp
 ), handed_today as(
   select id,snapshot s,jwpos_shared.closing_report_timestamp(snapshot->>'handedAt') handed_at,
    coalesce(snapshot->>'payment'='PAID',false) and coalesce(jwpos_shared.closing_report_timestamp(snapshot->>'paidAt'),stamp)<=stamp as is_paid
   from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'='HANDED_OVER'
    and jwpos_shared.closing_report_timestamp(snapshot->>'handedAt') >= (p_day::timestamp at time zone 'Asia/Jakarta')
    and jwpos_shared.closing_report_timestamp(snapshot->>'handedAt') < ((p_day+1)::timestamp at time zone 'Asia/Jakarta')
    and jwpos_shared.closing_report_timestamp(snapshot->>'handedAt')<=stamp
 )
 select jsonb_build_object(
  'customerCount',case when exists(select 1 from orders_today where nullif(trim(s->>'phone'),'') is null) then null else (select count(distinct nullif(trim(s->>'phone'),'')) from orders_today) end,
  'orderCount',(select count(*) from orders_today),
  'paidCount',(select count(*) from orders_today where is_paid),
  'cashCount',(select count(*) from orders_today where is_paid and s->>'method'='cash'),
  'qrisCount',(select count(*) from orders_today where is_paid and s->>'method' in('qris','transfer')),
  'otherPaidCount',(select count(*) from orders_today where is_paid and coalesce(s->>'method','') not in('cash','qris','transfer','owner_internal')),
  'ownerInternalCount',(select count(*) from orders_today where is_paid and jwpos_shared.is_internal(s)),
  'unpaidCount',(select count(*) from orders_today where not is_paid),
  'unpaid',coalesce((select jsonb_agg(jsonb_build_object('orderId',id,'number',nullif(s->>'number',''),'customer',nullif(s->>'customer','')) order by seq,id) from orders_today where not is_paid),'[]'::jsonb),
  'handoverCount',(select count(*) from handed_today),
  'handovers',coalesce((select jsonb_agg(jsonb_build_object('orderId',id,'number',nullif(s->>'number',''),'customer',nullif(s->>'customer',''),'paid',is_paid,'method',s->>'method','deliveryMode',case when s->>'deliveryMode' in('none','pickup','delivery','roundtrip') then s->>'deliveryMode' else null end) order by handed_at,id) from handed_today),'[]'::jsonb)
 ) into body;
 insert into jwpos_shared.closing_reports as existing(outlet_id,business_date,reported_at,actor_id,actor_label,report)
 values(p_outlet,p_day,stamp,who,label,body)
 on conflict(outlet_id,business_date) do update set
  reported_at=excluded.reported_at,actor_id=excluded.actor_id,actor_label=excluded.actor_label,report=excluded.report,revision=existing.revision+1
 where existing.report is distinct from excluded.report or existing.actor_id is distinct from excluded.actor_id or existing.actor_label is distinct from excluded.actor_label;
end $$;

create or replace function jwpos_shared.shift_note(p_id uuid,s jsonb) returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('id',p_id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt',
 'paidAt',s->>'paidAt','handedAt',s->>'handedAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,
 'method',s->>'method','ownerInternal',jwpos_shared.is_internal(s),'paymentSource',s->>'paymentSource',
 'paymentTiming',case when s->>'payment' is distinct from 'PAID' or s->>'paidAt' is null then null
  when s->>'readyAt' is not null and (s->>'paidAt')::timestamptz >= (s->>'readyAt')::timestamptz then 'pickup'
  when coalesce((s->>'paymentDeferred')::boolean,false) then 'before_pickup'
  else 'upfront' end,
 'items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal','price',i->'price','speed',i->'speed','dettol',i->'dettol','addonPrice',i->'addonPrice','softener',i->'softener','softenerPrice',i->'softenerPrice')),'[]'::jsonb) from jsonb_array_elements(s->'items') i))
$$;

create or replace function jwpos_shared.shift_close(p_outlet uuid,p_shift uuid,p_expected_day date) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();d date:=(now() at time zone 'Asia/Jakarta')::date;rec jwpos_shared.shifts%rowtype; stamp timestamptz; body jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select * into rec from jwpos_shared.shifts where id=p_shift and outlet_id=p_outlet and actor_id=who for update;
 if not found then raise exception 'SHIFT_FORBIDDEN' using errcode='42501';end if;
 if p_expected_day is distinct from rec.business_date then raise exception 'CLOSING_DAY_CHANGED';end if;
 if rec.closed_at is not null then return jsonb_build_object('shiftId',rec.id,'day',rec.business_date,'startedAt',rec.started_at,'closedAt',rec.closed_at);end if;
 if rec.business_date<>d then raise exception 'CLOSING_DAY_CHANGED';end if;
 perform jwpos_shared.close_with_report(p_outlet,jsonb_build_object('expectedDay',d::text));
 stamp:=clock_timestamp();
 -- New-order counts use status at this closing. Payment receipts use the
 -- actual payment event, not the order date or handover date.
 with ev as(select * from jwpos_shared.shift_events where shift_id=rec.id),
 created as(select e.order_id,e.happened_at,o.snapshot s from ev e join jwpos_shared.orders o on o.id=e.order_id and o.outlet_id=p_outlet where e.kind='created' and o.snapshot->>'status'<>'CANCELLED'),
 paid as(select e.order_id,e.happened_at,e.payload p,
    exists(select 1 from ev c where c.order_id=e.order_id and c.kind='created') created_here,
    -- Preserve the recorded payment even if a subsequent state changes.
    case when o.snapshot->>'payment'='PAID'
       and (o.snapshot->>'total')::bigint=(e.payload->>'amount')::bigint
       and o.snapshot->>'method' is not distinct from e.payload->>'method'
       and o.snapshot->>'paidAt' is not distinct from e.payload->'note'->>'paidAt'
      then jwpos_shared.shift_note(e.order_id,o.snapshot)
      else e.payload->'note' end note
    from ev e left join jwpos_shared.orders o on o.id=e.order_id and o.outlet_id=p_outlet where e.kind='paid' and coalesce(e.payload->>'method','')<>'owner_internal'),
 unpaid as(select order_id,happened_at,s from created where s->>'payment' is distinct from 'PAID'),
 handed as(select payload p,happened_at from ev where kind='handed')
 select jsonb_build_object(
 'orderCount',(select count(*) from created),
 'newPaid',jsonb_build_object(
   'cash',(select count(*) from created where s->>'payment'='PAID' and s->>'method'='cash'),
   'qris',(select count(*) from created where s->>'payment'='PAID' and s->>'method'='qris'),
   'other',(select count(*) from created where s->>'payment'='PAID' and coalesce(s->>'method','') not in('qris','cash','owner_internal')),
   'ownerInternal',(select count(*) from created where s->>'payment'='PAID' and jwpos_shared.is_internal(s))),
 'internalOrders',coalesce((select jsonb_agg(jwpos_shared.shift_note(order_id,s) order by happened_at desc,order_id) from created where jwpos_shared.is_internal(s)),'[]'::jsonb),
 'totalPayment',coalesce((select sum((p->>'amount')::bigint) from paid),0),
 'cash',coalesce((select sum((p->>'amount')::bigint) from paid where p->>'method'='cash'),0),
 'qris',coalesce((select sum((p->>'amount')::bigint) from paid where p->>'method'='qris'),0),
 'other',coalesce((select sum((p->>'amount')::bigint) from paid where coalesce(p->>'method','') not in('qris','cash','owner_internal')),0),
 'unpaid',coalesce((select jsonb_agg(jwpos_shared.shift_note(order_id,s) order by happened_at desc,order_id) from unpaid),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(note||jsonb_build_object('createdInShift',created_here) order by happened_at desc,order_id) from paid),'[]'::jsonb),
 'handovers',coalesce((select jsonb_agg(p order by happened_at desc,p->>'id') from handed),'[]'::jsonb),
 'pettyBalance',jwpos_shared.balance(p_outlet)) into body;
 update jwpos_shared.shifts set closed_at=stamp,report=body where id=rec.id;
 return jsonb_build_object('shiftId',rec.id,'day',rec.business_date,'startedAt',rec.started_at,'closedAt',stamp);
end $$;

commit;
