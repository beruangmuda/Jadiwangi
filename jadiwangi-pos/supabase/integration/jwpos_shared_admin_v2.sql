begin;
alter table jwpos_shared.audit add column details jsonb;
-- Owner and outlet-scoped Super Admin can make explicit, audited safe corrections.
create function jwpos_shared.admin_action(p_outlet uuid,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare who uuid:=auth.uid();r text;own uuid;oid uuid;reason text;before jsonb;after jsonb;v bigint;old_amount bigint;n text;stage text;route text[];d date;cl jwpos_shared.closings%rowtype;rec public.jwpos_service_catalog%rowtype;nowts timestamptz:=now();
begin
 r:=jwpos_shared.role_for(p_outlet);if who is null or r is null or r not in('owner','super_admin') then raise exception 'FORBIDDEN' using errcode='42501';end if;
 reason:=trim(coalesce(p_data->>'reason',''));if length(reason) not between 3 and 500 then raise exception 'REASON_REQUIRED';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 if p_action='catalog_price' then
  select * into strict rec from public.jwpos_service_catalog where owner_id=own and outlet_id=p_outlet and code=p_data->>'code' and kind='service' for update;
  v:=(p_data->>'price')::bigint;if v is null or v<=0 or v>1000000000 then raise exception 'INVALID_PRICE';end if;
  before:=jsonb_build_object('code',rec.code,'price',rec.unit_price);after:=jsonb_build_object('code',rec.code,'price',v);
  update public.jwpos_service_catalog set unit_price=v where owner_id=own and outlet_id=p_outlet and code=rec.code;
 elsif p_action in('cancel_order','correct_stage','correct_customer') then
  oid:=(p_data->>'id')::uuid;select snapshot into strict before from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
  if (p_data->>'rowVersion')::integer is distinct from (before->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
  if before->>'status' in('CANCELLED','HANDED_OVER') then raise exception 'ORDER_CLOSED';end if;
  after:=before;
  if p_action='cancel_order' then
   if before->>'payment' not in('UNPAID','EXPIRED','FAILED') then raise exception 'PAID_ORDER_REQUIRES_REFUND';end if;
   after:=after||jsonb_build_object('status','CANCELLED','cancelledAt',nowts);
  elsif p_action='correct_customer' then
   n:=trim(coalesce(p_data->>'customer',''));if length(n) not between 1 and 100 or not(coalesce(p_data->>'phone','')~'^628[0-9]{7,12}$') then raise exception 'INVALID_CUSTOMER';end if;
   after:=after||jsonb_build_object('customer',n,'phone',p_data->>'phone');
   if p_data->>'phone' is distinct from before->>'phone' then after:=after||jsonb_build_object('consent',false,'marketingConsent',false);end if;
  else
   stage:=p_data->>'stage';route:=array[]::text[];
   if exists(select 1 from jsonb_array_elements(before->'items') i where i->>'serviceId' not like 'setrika-%') then route:=route||array['WASHING','DRYER'];end if;
   if exists(select 1 from jsonb_array_elements(before->'items') i where i->>'serviceId' not like 'lipat-%') then route:=route||array['IRON_QUEUE'];end if;
   route:=route||array['PACKING','READY'];
   if stage='RECEIVED' then after:=(after-'stage'-'readyAt')||jsonb_build_object('status','RECEIVED');
   elsif stage=any(route) then after:=(after-'readyAt')||jsonb_build_object('stage',stage,'status',case when stage='READY' then 'READY' else 'IN_PROGRESS' end,'stageHistory',coalesce(after->'stageHistory','[]'::jsonb)||jsonb_build_array(jsonb_build_object('stage',stage,'at',nowts)));
    if stage='READY' then after:=after||jsonb_build_object('readyAt',nowts);end if;
   else raise exception 'INVALID_STAGE';end if;
  end if;
  after:=after||jsonb_build_object('rowVersion',(before->>'rowVersion')::integer+1);
  update jwpos_shared.orders set snapshot=after,updated_at=nowts where id=oid and outlet_id=p_outlet;
  -- Store material aspects only in audit; never duplicate customer phone in an audit log.
  before:=before-'phone'-'customer'-'receiptIdentity'-'messageSettings'-'notices';
  after:=after-'phone'-'customer'-'receiptIdentity'-'messageSettings'-'notices';
 elsif p_action='expense_revision' then
  oid:=(p_data->>'id')::uuid;select amount,to_jsonb(e)-'evidence_path' into strict old_amount,before from jwpos_shared.expenses e where id=oid and outlet_id=p_outlet for update;
  v:=(p_data->>'amount')::bigint;n:=trim(coalesce(p_data->>'note',''));
  if v is null or v<=0 or length(n) not between 1 and 500 or v-old_amount>jwpos_shared.balance(p_outlet) then raise exception 'INVALID_EXPENSE_REVISION';end if;
  update jwpos_shared.expenses set amount=v,note=n where id=oid and outlet_id=p_outlet;
  after:=before||jsonb_build_object('amount',v,'note',n);
 elsif p_action='reclose' then
  d:=(p_data->>'day')::date;if d>(now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_DATE';end if;
  select * into strict cl from jwpos_shared.closings where outlet_id=p_outlet and business_date=d for update;
  before:=cl.totals;after:=jwpos_shared.totals(p_outlet,d)||jsonb_build_object('pettyBalance',
   coalesce((select sum(amount) from jwpos_shared.funds where outlet_id=p_outlet and (at at time zone 'Asia/Jakarta')::date<=d),0)-coalesce((select sum(amount) from jwpos_shared.expenses where outlet_id=p_outlet and (at at time zone 'Asia/Jakarta')::date<=d),0));
  if before is distinct from after then update jwpos_shared.closings set totals=after,revision=revision+1,closed_at=nowts,actor=who where outlet_id=p_outlet and business_date=d;end if;
 else raise exception 'UNKNOWN_ADMIN_ACTION';end if;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id,details) values(p_outlet,who,p_action,oid,jsonb_build_object('reason',reason,'before',before,'after',after));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function jwpos_shared.admin_action(uuid,text,jsonb) from public,anon;grant execute on function jwpos_shared.admin_action(uuid,text,jsonb) to authenticated;
create function public.jwpos_admin(p_outlet uuid,p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$ select jwpos_shared.admin_action(p_outlet,p_action,p_data) $$;
revoke all on function public.jwpos_admin(uuid,text,jsonb) from public,anon;grant execute on function public.jwpos_admin(uuid,text,jsonb) to authenticated;

-- The storage service (not SQL DELETE) removes only expired blobs; keep expense metadata.
create function jwpos_shared.expired_photos(p_outlet uuid) returns text[] language plpgsql stable security definer set search_path='' as $$
begin
 if jwpos_shared.role_for(p_outlet) is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
 return coalesce((select array_agg(name) from (
 select o.name from storage.objects o left join jwpos_shared.expenses e on e.evidence_path=o.name
 where o.bucket_id='jwpos-shared-evidence' and split_part(o.name,'/',1)=p_outlet::text
 and ((e.outlet_id=p_outlet and e.evidence_expires_at<=now()) or (e.id is null and o.created_at<=now()-interval '2 months')) limit 100
 ) x),array[]::text[]);
end $$;
revoke all on function jwpos_shared.expired_photos(uuid) from public,anon;grant execute on function jwpos_shared.expired_photos(uuid) to authenticated;
create function public.jwpos_expired_photos(p_outlet uuid) returns text[] language sql security invoker set search_path='' as $$ select jwpos_shared.expired_photos(p_outlet) $$;
revoke all on function public.jwpos_expired_photos(uuid) from public,anon;grant execute on function public.jwpos_expired_photos(uuid) to authenticated;
commit;
