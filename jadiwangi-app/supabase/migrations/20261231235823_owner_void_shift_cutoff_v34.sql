-- Preserve completed shift and daily closing protections, but allow a new note created and paid after an earlier shift closing.
create or replace function jwpos_shared.void_wrong_payment(p_outlet uuid,p_data jsonb) returns jsonb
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
 or exists(select 1 from jwpos_shared.closings c where c.outlet_id=p_outlet and (
   (c.business_date=o.business_date and (nullif(o.snapshot->>'createdAt','') is null or (o.snapshot->>'createdAt')::timestamptz<=c.closed_at))
   or (c.business_date=p.payment_date and p.confirmed_at<=c.closed_at))) then raise exception 'VOID_ALREADY_CLOSED';end if;
 -- Keep original paid snapshot/ledger fields for payment audit/trigger integrity. Status CANCELLED removes monetary and operational aggregates.
 after_s:=o.snapshot||jsonb_build_object('status','CANCELLED','cancelledAt',ts,'voidedWrongPayment',true,'rowVersion',(o.snapshot->>'rowVersion')::integer+1);
 update jwpos_shared.orders set snapshot=after_s,updated_at=ts where id=oid and outlet_id=p_outlet;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id,details) values(p_outlet,who,'void_wrong_payment',oid,
 jsonb_build_object('reason',reason,'number',o.snapshot->>'number','originalMethod',p.method,'amount',p.amount,'paidAt',p.confirmed_at,'beforeStatus',o.snapshot->>'status','afterStatus','CANCELLED','refundExecuted',false));
 return jsonb_build_object('ok',true);
end $$;
