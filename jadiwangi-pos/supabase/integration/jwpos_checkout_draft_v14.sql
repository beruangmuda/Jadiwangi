begin;
-- Drafts are separate from orders and all financial/production reports. Price
-- snapshot is validated by the existing authoritative create command. Use a
-- nested subtransaction to roll back its temporary order, audit and realtime
-- pulse before storing the quote. Only finalize consumes a receipt sequence.
create table jwpos_shared.checkout_drafts(
 id uuid primary key,
 outlet_id uuid not null references public.jw2_outlets(id),
 actor uuid not null references auth.users(id),
 quote jsonb not null,
 prepared_at timestamptz not null default now()
);
alter table jwpos_shared.checkout_drafts enable row level security;
revoke all on jwpos_shared.checkout_drafts from public,anon,authenticated;
create index checkout_drafts_outlet_idx on jwpos_shared.checkout_drafts(outlet_id,prepared_at desc);

create function jwpos_shared.prepare_checkout(p_outlet uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
  return draft.quote||jsonb_build_object('isDraft',true,'number','Draft pembayaran');
 end if;
 begin
  result:=jwpos_shared.command(p_outlet,'create',p_data);
  raise exception 'ROLLBACK_QUOTE_ONLY' using errcode='JWD01';
 exception when sqlstate 'JWD01' then null;
 end;
 if result is null or result->>'id' is distinct from oid::text or result->>'outletId' is distinct from p_outlet::text then raise exception 'INVALID_ORDER';end if;
 insert into jwpos_shared.checkout_drafts(id,outlet_id,actor,quote) values(oid,p_outlet,actor_id,result);
 return result||jsonb_build_object('isDraft',true,'number','Draft pembayaran');
end $$;

create function jwpos_shared.list_checkout_drafts(p_outlet uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text:=jwpos_shared.role_for(p_outlet);
begin
 if auth.uid() is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 return coalesce((select jsonb_agg(quote||jsonb_build_object('isDraft',true,'number','Draft pembayaran') order by prepared_at desc) from jwpos_shared.checkout_drafts where outlet_id=p_outlet and (actor=auth.uid() or r in('owner','super_admin'))),'[]'::jsonb);
end $$;

create function jwpos_shared.finalize_checkout(p_outlet uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();r text:=jwpos_shared.role_for(p_outlet);oid uuid;mode text;draft jwpos_shared.checkout_drafts%rowtype;result jsonb;seqno integer;ts timestamptz:=now();d date:=(now() at time zone 'Asia/Jakarta')::date;prefix text;duration interval;
begin
 if actor_id is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 oid:=(p_data->>'id')::uuid;mode:=p_data->>'mode';
 if oid is null or mode is null or mode not in('cash','qris_static','deferred') then raise exception 'INVALID_CHECKOUT';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select snapshot into result from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
 if found then
  -- Idempotent response after a lost network acknowledgement. Never allow a
  -- retry to switch the payment method or create a second receipt.
  if result->>'status'='CANCELLED' then raise exception 'ORDER_CANCELLED';end if;
  if mode='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
  if mode='cash' and result->>'payment'='PAID' and result->>'method'='cash' and (result->>'cashReceived')::bigint=(p_data->>'cashReceived')::bigint then return result;end if;
  if mode='deferred' and coalesce((result->>'paymentDeferred')::boolean,false) then return result;end if;
  raise exception 'PAYMENT_ALREADY_RECORDED';
 end if;
 select * into strict draft from jwpos_shared.checkout_drafts where id=oid and outlet_id=p_outlet for update;
 if draft.actor<>actor_id and r not in('owner','super_admin') then raise exception 'DRAFT_FORBIDDEN' using errcode='42501';end if;
 if (p_data->>'rowVersion')::integer is distinct from (draft.quote->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
 select coalesce(max(o.seq),0)+1 into seqno from jwpos_shared.orders o where o.outlet_id=p_outlet and o.business_date=d;
 prefix:=split_part(draft.quote->>'number','/',1);
 duration:=(draft.quote->>'dueAt')::timestamptz-(draft.quote->>'createdAt')::timestamptz;
 result:=(draft.quote-'isDraft')||jsonb_build_object('number',prefix||'/'||to_char(d,'YYYYMMDD')||'/'||lpad(seqno::text,greatest(3,length(seqno::text)),'0'),'createdAt',ts,'dueAt',ts+duration);
 insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values(oid,p_outlet,d,seqno,result);
 if mode='cash' then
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
revoke all on function jwpos_shared.prepare_checkout(uuid,jsonb),jwpos_shared.list_checkout_drafts(uuid),jwpos_shared.finalize_checkout(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.prepare_checkout(uuid,jsonb),jwpos_shared.list_checkout_drafts(uuid),jwpos_shared.finalize_checkout(uuid,jsonb) to authenticated;
create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_action='close' and p_data ? 'expectedDay' and (p_data->>'expectedDay') is distinct from ((now() at time zone 'Asia/Jakarta')::date)::text then raise exception 'CLOSING_DAY_CHANGED: Hari sudah berganti. Periksa rekap hari ini sebelum closing.';end if;
 if p_action='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
 if p_action='checkout_prepare' then return jwpos_shared.prepare_checkout(p_outlet,p_data);end if;
 if p_action='checkout_drafts' then return jwpos_shared.list_checkout_drafts(p_outlet);end if;
 if p_action='get_with_drafts' then return jwpos_shared.command(p_outlet,'get',p_data)||jsonb_build_object('checkoutDrafts',jwpos_shared.list_checkout_drafts(p_outlet));end if;
 if p_action='checkout_finalize' then return jwpos_shared.finalize_checkout(p_outlet,p_data);end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;
revoke all on function public.jwpos_sync(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_sync(uuid,text,jsonb) to authenticated;
commit;
