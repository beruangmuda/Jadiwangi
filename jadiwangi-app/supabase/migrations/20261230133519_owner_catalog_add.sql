-- Owner-managed catalog additions and explicit voiding of erroneously recorded manual payments.
-- Existing payment facts and photos remain immutable; no bank/payment-provider calls.
create function jwpos_shared.catalog_add(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); own uuid; cat text:=p_data->>'category'; n text:=trim(coalesce(p_data->>'name','')); 
 unit_name text; base_speed text; base_price bigint; express_price bigint; days integer; mins integer; min_qty numeric;
 process text:=p_data->>'process'; req uuid; prefix text; base_code text; exp_code text;
 existing public.jwpos_service_catalog%rowtype; exp_existing public.jwpos_service_catalog%rowtype;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 if cat not in ('Kiloan','Bed Cover','Selimut','Bantal & Boneka','Satuan · Atasan','Satuan · Bawahan','Satuan · Ibadah','Sepatu & Tas','Karpet & Gorden','Kasur','Lantai') or cat is null or length(n) not between 2 and 100 then raise exception 'INVALID_SERVICE';end if;
 req:=(p_data->>'requestId')::uuid; base_price:=(p_data->>'price')::bigint;express_price:=(p_data->>'expressPrice')::bigint;days:=(p_data->>'days')::integer;
 if req is null or base_price is null or base_price not between 1 and 1000000000 or days is null or days not between 1 and 30 then raise exception 'INVALID_SERVICE';end if;
 unit_name:=case when cat='Kiloan' then 'kg' when cat='Karpet & Gorden' then 'm' else 'pcs' end;
 base_speed:=case when cat in ('Kiloan','Bed Cover','Selimut','Satuan · Atasan','Satuan · Bawahan','Satuan · Ibadah') then 'regular' else 'standard' end;
 if base_speed='regular' and days<>2 or express_price is not null and (base_speed<>'regular' or express_price not between 1 and 1000000000) then raise exception 'INVALID_SPEED';end if;
 if cat='Kiloan' and (process is null or process not in ('cks','lipat','setrika')) then raise exception 'INVALID_PROCESS';end if;
 prefix:=case when cat='Kiloan' then process||'-' else 'premium-' end;
 base_code:=prefix||req::text||case when base_speed='regular' then '-reg' else '-std' end;
 exp_code:=prefix||req::text||'-exp'; mins:=days*1440; min_qty:=case when unit_name='kg' then 5 else 1 end;
 select * into existing from public.jwpos_service_catalog where owner_id=own and outlet_id=p_outlet and code=base_code;
 if found then
  select * into exp_existing from public.jwpos_service_catalog where owner_id=own and outlet_id=p_outlet and code=exp_code;
  if row(existing.category,existing.item_name,existing.unit,existing.unit_price,existing.turnaround_minutes,existing.speed,existing.minimum_quantity,existing.kind)
      is not distinct from row(cat,n,unit_name,base_price,mins,base_speed,min_qty,'service'::text)
    and (express_price is null and exp_existing.code is null or express_price is not null and row(exp_existing.category,exp_existing.item_name,exp_existing.unit_price,exp_existing.speed,exp_existing.turnaround_minutes)
      is not distinct from row(cat,n,express_price,'express'::text,360)) then return jsonb_build_object('ok',true);end if;
  raise exception 'REQUEST_ALREADY_USED';
 end if;
 -- Names are unique in a POS group: variants share one base item. No duplicate checklist rows.
 if exists(select 1 from public.jwpos_service_catalog c where c.owner_id=own and c.outlet_id=p_outlet and c.category=cat and lower(trim(c.item_name))=lower(n)) then raise exception 'SERVICE_ALREADY_EXISTS';end if;
 insert into public.jwpos_service_catalog(owner_id,outlet_id,code,category,item_name,unit,unit_price,turnaround_minutes,speed,minimum_quantity,kind,source_document)
 values(own,p_outlet,base_code,cat,n,unit_name,base_price,mins,base_speed,min_qty,'service','Owner · Jadiwangi App');
 if express_price is not null then
  insert into public.jwpos_service_catalog(owner_id,outlet_id,code,category,item_name,unit,unit_price,turnaround_minutes,speed,minimum_quantity,kind,source_document)
  values(own,p_outlet,exp_code,cat,n,unit_name,express_price,360,'express',min_qty,'service','Owner · Jadiwangi App');
 end if;
 insert into jwpos_shared.audit(outlet_id,actor,action,details) values(p_outlet,who,'catalog_add',jsonb_build_object('requestId',req,'category',cat,'name',n,'code',base_code,'price',base_price,'expressPrice',express_price,'minutes',mins));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function jwpos_shared.catalog_add(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.catalog_add(uuid,jsonb) to authenticated;

-- Only an active, not-yet-processed manual paid note that has not entered a closing
-- may be voided for a misrecorded payment. Recreating it in POS records the actual payment.
create function jwpos_shared.void_wrong_payment(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); oid uuid:=(p_data->>'id')::uuid; o jwpos_shared.orders%rowtype;
 p jwpos_shared.live_order_payments%rowtype; reason text:=trim(coalesce(p_data->>'reason','')); after_s jsonb; ts timestamptz:=now();
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if length(reason) not between 3 and 500 or p_data->>'confirmNoRefund' is distinct from 'true' then raise exception 'REASON_REQUIRED';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select * into strict o from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
 if (p_data->>'rowVersion')::integer is distinct from (o.snapshot->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
 if o.snapshot->>'status' not in ('RECEIVED','IN_PROGRESS','READY') or coalesce((o.snapshot->>'isDraft')::boolean,false) or o.snapshot->>'payment' is distinct from 'PAID' or jwpos_shared.is_internal(o.snapshot) then raise exception 'ORDER_NOT_VOIDABLE';end if;
 select * into strict p from jwpos_shared.live_order_payments where order_id=oid and outlet_id=p_outlet for update;
 if p.payment_source not in ('cash','qris_static') or p.method is distinct from o.snapshot->>'method' or o.snapshot->>'paymentSource'='midtrans' then raise exception 'ONLY_MANUAL_PAYMENT';end if;
 if o.snapshot->>'status'<>'RECEIVED' or exists(select 1 from jwpos_shared.production_work w where w.order_id=oid) then raise exception 'VOID_HAS_PRODUCTION';end if;
 if exists(select 1 from jwpos_shared.shifts s join jwpos_shared.shift_events e on e.shift_id=s.id where s.outlet_id=p_outlet and e.order_id=oid and s.closed_at is not null)
 or exists(select 1 from jwpos_shared.closings c where c.outlet_id=p_outlet and c.business_date in (o.business_date,p.payment_date)) then raise exception 'VOID_ALREADY_CLOSED';end if;
 -- Keep original paid snapshot/ledger fields for payment audit/trigger integrity. Status CANCELLED removes monetary and operational aggregates.
 after_s:=o.snapshot||jsonb_build_object('status','CANCELLED','cancelledAt',ts,'voidedWrongPayment',true,'rowVersion',(o.snapshot->>'rowVersion')::integer+1);
 update jwpos_shared.orders set snapshot=after_s,updated_at=ts where id=oid and outlet_id=p_outlet;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id,details) values(p_outlet,who,'void_wrong_payment',oid,
 jsonb_build_object('reason',reason,'number',o.snapshot->>'number','originalMethod',p.method,'amount',p.amount,'paidAt',p.confirmed_at,'beforeStatus',o.snapshot->>'status','afterStatus','CANCELLED','refundExecuted',false));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function jwpos_shared.void_wrong_payment(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.void_wrong_payment(uuid,jsonb) to authenticated;

create or replace function public.jwpos_admin(p_outlet uuid,p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select case when p_action='catalog_add' then jwpos_shared.catalog_add(p_outlet,p_data)
 when p_action='void_wrong_payment' then jwpos_shared.void_wrong_payment(p_outlet,p_data)
 when p_action='reclose' then jwpos_shared.reclose_with_report(p_outlet,p_data)
 else jwpos_shared.admin_action(p_outlet,p_action,p_data) end
$$;
revoke all on function public.jwpos_admin(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_admin(uuid,text,jsonb) to authenticated;

-- Keep immutable original payment facts, but voided notes never increase loyalty or future closing receipts.
CREATE OR REPLACE FUNCTION jwpos_shared.customer_loyalty_facts(p_outlet uuid, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text:=jwpos_shared.role_for(p_outlet); own uuid; phone text:=jwpos_shared.normalize_directory_phone(p_phone); money bigint:=0; internal boolean:=false; out jsonb;
begin
 if auth.uid() is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 if phone is not null then
  internal:=jwpos_shared.internal_contact_name(p_outlet,phone) is not null;
  if not internal and exists(select 1 from jwpos_shared.customer_directory d where d.outlet_id=p_outlet and d.owner_id=own and d.phone_normalized=phone) then
   select coalesce((select sum(h.paid-h.change) from jwpos_shared.historical_receipts h where h.owner_id=own and h.phone_id=phone),0)+
          coalesce((select sum(p.amount) from jwpos_shared.live_order_payments p join jwpos_shared.customer_order_child c on c.order_id=p.order_id and c.outlet_id=p.outlet_id and c.owner_id=p.owner_id join jwpos_shared.orders o on o.id=p.order_id and o.outlet_id=p.outlet_id where p.owner_id=own and c.phone_id=phone and p.method in('cash','qris') and o.snapshot->>'status'<>'CANCELLED'),0) into money;
  end if;
 end if;
 out:=jsonb_build_object('loyal',not internal and money>10000000);
 if r in('owner','super_admin') then out:=out||jsonb_build_object('lifetimePaid',money);end if;
 return out;
end $function$;

CREATE OR REPLACE FUNCTION jwpos_shared.shift_close(p_outlet uuid, p_shift uuid, p_expected_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    from ev e left join jwpos_shared.orders o on o.id=e.order_id and o.outlet_id=p_outlet where e.kind='paid' and coalesce(e.payload->>'method','')<>'owner_internal' and o.snapshot->>'status'<>'CANCELLED'),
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
end $function$;

-- Exclude voided payments from the active financial transaction index.
create or replace view jwpos_shared.live_financial_transaction_index with (security_invoker=true) as
 select 'payment:'||p.payment_id::text as transaction_id,p.payment_id as source_id,p.owner_id,p.outlet_id,p.order_id,
 p.payment_date as business_date,p.confirmed_at as recorded_at,
 case when p.method='owner_internal' then 'owner_internal' else 'sale_receipt' end as event_type,
 p.method,p.amount,p.order_amount as reference_amount,'pos_payment'::text as source_type,'sale'::text as category
 from jwpos_shared.live_order_payments p join jwpos_shared.orders ord on ord.id=p.order_id and ord.outlet_id=p.outlet_id
 where ord.snapshot->>'status'<>'CANCELLED'
 union all
 select 'owner_ledger:'||e.id::text,e.id,e.owner_id,e.outlet_id,null::uuid,e.business_date,e.created_at,
 case when e.kind='income' then 'legacy_manual_income' when lower(trim(e.category))='petty cash' then 'owner_petty_funding_record' when lower(trim(e.category))='kasbon' then 'employee_advance' else 'owner_operating_expense' end,
 e.method,e.amount,e.amount,'owner_ledger',e.category
 from public.jw2_ledger e
 union all
 select 'petty_spend:'||e.id::text,e.id,o.owner_id,e.outlet_id,null::uuid,(e.at at time zone 'Asia/Jakarta')::date,e.at,'petty_wallet_expense','cash',e.amount,e.amount,'petty_spend','Petty Cash'
 from jwpos_shared.expenses e join public.jw2_outlets o on o.id=e.outlet_id
 union all
 select 'petty_fund:'||f.id::text,f.id,o.owner_id,f.outlet_id,null::uuid,(f.at at time zone 'Asia/Jakarta')::date,f.at,'petty_wallet_transfer','cash',f.amount,f.amount,'petty_fund','Petty Cash'
 from jwpos_shared.funds f join public.jw2_outlets o on o.id=f.outlet_id;
