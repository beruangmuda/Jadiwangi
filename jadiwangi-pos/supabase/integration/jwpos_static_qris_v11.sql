begin;
-- Static QRIS is a staff-attested payment, not a gateway settlement. The QR code
-- is the merchant's existing physical code; only the receipt evidence is uploaded.
create table jwpos_shared.static_qris_payments(
 order_id uuid primary key references jwpos_shared.orders(id) on delete cascade,
 outlet_id uuid not null references public.jw2_outlets(id),
 request_id uuid not null unique,
 reference text not null check(length(reference) between 4 and 80),
 amount bigint not null check(amount>0),
 confirmed_at timestamptz not null,
 actor uuid not null references auth.users(id),
 evidence_path text not null unique,
 evidence_expires_at timestamptz not null,
 unique(outlet_id,reference)
);
alter table jwpos_shared.static_qris_payments enable row level security;
revoke all on jwpos_shared.static_qris_payments from public,anon,authenticated;

create or replace function jwpos_shared.evidence_upload(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select case when p_name~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(qris/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
 then jwpos_shared.role_for(split_part(p_name,'/',1)::uuid) is not null else false end
$$;
create or replace function jwpos_shared.evidence_read(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from jwpos_shared.expenses e where e.evidence_path=p_name and e.evidence_expires_at>now() and jwpos_shared.role_for(e.outlet_id) is not null)
 or exists(select 1 from jwpos_shared.static_qris_payments q where q.evidence_path=p_name and q.evidence_expires_at>now() and jwpos_shared.role_for(q.outlet_id)='owner')
$$;

create function jwpos_shared.confirm_static_qris(p_outlet uuid,p_data jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); oid uuid; rid uuid; snap jsonb; ref text; value bigint; path text; ts timestamptz:=now(); existing jwpos_shared.static_qris_payments%rowtype; ver integer;
begin
 if actor_id is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 oid:=(p_data->>'id')::uuid;rid:=(p_data->>'requestId')::uuid;ref:=upper(regexp_replace(trim(coalesce(p_data->>'reference','')),'[[:space:]]+','','g'));
 value:=(p_data->>'amount')::bigint;ver:=(p_data->>'rowVersion')::integer;
 if oid is null or rid is null or ref !~ '^[A-Z0-9./_-]{4,80}$' or value is null or value<=0 or p_data->'checked' is distinct from 'true'::jsonb then raise exception 'QRIS_CHECK_REQUIRED';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select snapshot into strict snap from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
 select * into existing from jwpos_shared.static_qris_payments where order_id=oid;
 if found then
  if existing.request_id=rid and existing.reference=ref and existing.amount=value and existing.actor=actor_id then return snap;end if;
  raise exception 'PAYMENT_ALREADY_RECORDED';
 end if;
 if ver is distinct from (snap->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
 if snap->>'payment' not in ('UNPAID','FAILED','EXPIRED') or snap->>'status' in ('CANCELLED','HANDED_OVER') then raise exception 'PAYMENT_ALREADY_RECORDED';end if;
 if value is distinct from (snap->>'total')::bigint then raise exception 'QRIS_AMOUNT_MISMATCH';end if;
 if exists(select 1 from jwpos_shared.static_qris_payments q where q.outlet_id=p_outlet and q.reference=ref) then raise exception 'QRIS_REFERENCE_USED';end if;
 path:=p_outlet::text||'/qris/'||rid::text||'.jpg';
 if not exists(select 1 from storage.objects o where o.bucket_id='jwpos-shared-evidence' and o.name=path and o.owner_id=actor_id::text and o.created_at>=ts-interval '24 hours' and coalesce((o.metadata->>'size')::bigint,0) between 1 and 409600) then raise exception 'QRIS_PHOTO_REQUIRED';end if;
 insert into jwpos_shared.static_qris_payments(order_id,outlet_id,request_id,reference,amount,confirmed_at,actor,evidence_path,evidence_expires_at) values(oid,p_outlet,rid,ref,value,ts,actor_id,path,ts+interval '2 months');
 snap:=snap||jsonb_build_object('payment','PAID','method','qris','paymentSource','qris_static','paidAt',ts,'rowVersion',ver+1);
 update jwpos_shared.orders set snapshot=snap,updated_at=ts where id=oid and outlet_id=p_outlet;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id,details) values(p_outlet,actor_id,'qris_static_confirmed',oid,jsonb_build_object('amount',value,'manualConfirmation',true));
 return snap;
end $$;
revoke all on function jwpos_shared.confirm_static_qris(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.confirm_static_qris(uuid,jsonb) to authenticated;

create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_action='close' and p_data ? 'expectedDay' and (p_data->>'expectedDay') is distinct from ((now() at time zone 'Asia/Jakarta')::date)::text then raise exception 'CLOSING_DAY_CHANGED: Hari sudah berganti. Periksa rekap hari ini sebelum closing.';end if;
 if p_action='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;
revoke all on function public.jwpos_sync(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_sync(uuid,text,jsonb) to authenticated;

create function jwpos_shared.owner_qris_proof(p_outlet uuid,p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare proof jwpos_shared.static_qris_payments%rowtype;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 select * into proof from jwpos_shared.static_qris_payments where outlet_id=p_outlet and order_id=p_order;
 if not found then return null;end if;
 return jsonb_build_object('orderId',proof.order_id,'reference',proof.reference,'amount',proof.amount,'confirmedAt',proof.confirmed_at,'expiresAt',proof.evidence_expires_at,'storagePath',case when proof.evidence_expires_at>now() then proof.evidence_path else null end);
end $$;
revoke all on function jwpos_shared.owner_qris_proof(uuid,uuid) from public,anon;
grant execute on function jwpos_shared.owner_qris_proof(uuid,uuid) to authenticated;
create function public.jwpos_owner_qris_proof(p_outlet uuid,p_order uuid) returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_qris_proof(p_outlet,p_order)$$;
revoke all on function public.jwpos_owner_qris_proof(uuid,uuid) from public,anon;
grant execute on function public.jwpos_owner_qris_proof(uuid,uuid) to authenticated;

-- Existing Edge Function deletes expired files using this ACL-checked listing.
create or replace function jwpos_shared.expired_photos(p_outlet uuid) returns text[] language plpgsql stable security definer set search_path='' as $$
begin
 if jwpos_shared.role_for(p_outlet) is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
 return coalesce((select array_agg(name) from (
 select o.name from storage.objects o left join jwpos_shared.expenses e on e.evidence_path=o.name
 left join jwpos_shared.static_qris_payments q on q.evidence_path=o.name
 where o.bucket_id='jwpos-shared-evidence' and split_part(o.name,'/',1)=p_outlet::text
 and ((e.outlet_id=p_outlet and e.evidence_expires_at<=now()) or (q.outlet_id=p_outlet and q.evidence_expires_at<=now()) or (e.id is null and q.order_id is null and o.created_at<=now()-interval '2 months')) limit 100
 ) x),array[]::text[]);
end $$;
commit;
