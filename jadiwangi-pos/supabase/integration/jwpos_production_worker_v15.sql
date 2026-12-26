begin;
-- Actual work, separately from order revenue. Only one attribution per order and
-- task; an interrupted/replayed stage cannot double-credit a payroll quantity.
create table jwpos_shared.production_work(
 order_id uuid not null references jwpos_shared.orders(id) on delete cascade,
 outlet_id uuid not null references public.jw2_outlets(id),
 kind text not null check(kind in('wash','iron')),
 actor_id uuid references auth.users(id),
 actor_label text,
 started_at timestamptz,
 completed_at timestamptz,
 completed_by uuid references auth.users(id),
 kg numeric(18,3) not null check(kg>=0),
 pieces bigint not null check(pieces>=0),
 primary key(order_id,kind)
);
create index production_work_month_idx on jwpos_shared.production_work(outlet_id,completed_at,actor_id) where completed_at is not null;
alter table jwpos_shared.production_work enable row level security;
revoke all on jwpos_shared.production_work from public,anon,authenticated;

create table jwpos_shared.production_payroll_links(
 outlet_id uuid not null references public.jw2_outlets(id),
 employee_key text not null,
 actor_id uuid not null references auth.users(id),
 updated_at timestamptz not null default now(),
 primary key(outlet_id,employee_key),
 unique(outlet_id,actor_id)
);
alter table jwpos_shared.production_payroll_links enable row level security;
revoke all on jwpos_shared.production_payroll_links from public,anon,authenticated;

create function jwpos_shared.worker_label(p_outlet uuid,p_actor uuid) returns text language sql stable security definer set search_path='' as $$
 select case when p_actor is null then 'Belum teratribusi'
 when exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=p_actor) then 'Owner'
 else coalesce((select username from jwpos_shared.staff_identities where user_id=p_actor),'Pegawai #'||right(p_actor::text,4)) end
$$;
revoke all on function jwpos_shared.worker_label(uuid,uuid) from public,anon,authenticated;

create function jwpos_shared.current_worker(p_outlet uuid) returns text language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 return jwpos_shared.worker_label(p_outlet,auth.uid());
end $$;
revoke all on function jwpos_shared.current_worker(uuid) from public,anon;
grant execute on function jwpos_shared.current_worker(uuid) to authenticated;

-- The existing service snapshots carry actual quantity and service IDs. Chargeable
-- minimum weight (billable) is not the worker's physical output.
create function jwpos_shared.start_work(p_outlet uuid,p_order uuid,p_kind text,p_actor uuid,p_snapshot jsonb,p_ts timestamptz) returns void
 language plpgsql set search_path='' as $$
declare kg_value numeric;pieces_value bigint;
begin
 if p_kind not in('wash','iron') then raise exception 'INVALID_WORK';end if;
 select coalesce(sum((i->>'actual')::numeric) filter(where i->>'unit'='kg'),0),
 case when p_kind='wash' then coalesce(sum((i->>'actual')::numeric) filter(where i->>'unit'='pcs'),0)::bigint else 0 end
 into kg_value,pieces_value from jsonb_array_elements(p_snapshot->'items') i
 where (p_kind='wash' and i->>'serviceId' not like 'setrika-%') or (p_kind='iron' and i->>'serviceId' not like 'lipat-%');
 insert into jwpos_shared.production_work(order_id,outlet_id,kind,actor_id,actor_label,started_at,kg,pieces)
 values(p_order,p_outlet,p_kind,p_actor,case when p_actor is not null then jwpos_shared.worker_label(p_outlet,p_actor) end,case when p_actor is not null then p_ts end,kg_value,pieces_value)
 on conflict(order_id,kind) do nothing;
end $$;
revoke all on function jwpos_shared.start_work(uuid,uuid,text,uuid,jsonb,timestamptz) from public,anon,authenticated;

create function jwpos_shared.complete_work(p_outlet uuid,p_order uuid,p_kind text,p_actor uuid,p_snapshot jsonb,p_ts timestamptz) returns void
 language plpgsql set search_path='' as $$
begin
 -- Pre-migration/legacy work without an observed START stays explicitly
 -- unattributed, instead of guessing who did the physical work.
 perform jwpos_shared.start_work(p_outlet,p_order,p_kind,null,p_snapshot,p_ts);
 update jwpos_shared.production_work set completed_at=p_ts,completed_by=p_actor
 where order_id=p_order and outlet_id=p_outlet and kind=p_kind and completed_at is null;
end $$;
revoke all on function jwpos_shared.complete_work(uuid,uuid,text,uuid,jsonb,timestamptz) from public,anon,authenticated;

create function jwpos_shared.start_ironing(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();oid uuid;old jsonb;after jsonb;ts timestamptz:=now();w jwpos_shared.production_work%rowtype;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 oid:=(p_data->>'id')::uuid;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select snapshot into strict old from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
 if old->>'stage' is distinct from 'IRON_QUEUE' or old->>'status' is distinct from 'IN_PROGRESS' then raise exception 'NOT_IRON_QUEUE';end if;
 select * into w from jwpos_shared.production_work where order_id=oid and kind='iron';
 if found then
  if w.actor_id=who and w.completed_at is null then return old;end if;
  raise exception 'IRONING_ALREADY_ASSIGNED';
 end if;
 if (p_data->>'rowVersion')::integer is distinct from (old->>'rowVersion')::integer then raise exception 'STALE_ORDER_REFRESH';end if;
 perform jwpos_shared.start_work(p_outlet,oid,'iron',who,old,ts);
 after:=old||jsonb_build_object('ironingWorker',jwpos_shared.worker_label(p_outlet,who),'ironingStartedAt',ts,'rowVersion',(old->>'rowVersion')::integer+1);
 update jwpos_shared.orders set snapshot=after,updated_at=ts where id=oid and outlet_id=p_outlet;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id) values(p_outlet,who,'start_ironing',oid);
 return after;
end $$;
revoke all on function jwpos_shared.start_ironing(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.start_ironing(uuid,jsonb) to authenticated;

create function jwpos_shared.order_with_worker(p_outlet uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();oid uuid;before jsonb;after jsonb;ts timestamptz:=now();label text;stage_now text;stage_before text;last_index integer;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 oid:=(p_data->>'id')::uuid;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select snapshot into strict before from jwpos_shared.orders where id=oid and outlet_id=p_outlet for update;
 -- Existing command enforces payment/stage validation and version, and ignores client attribution.
 after:=jwpos_shared.command(p_outlet,'order',p_data);
 stage_now:=after->>'stage';stage_before:=before->>'stage';label:=jwpos_shared.worker_label(p_outlet,who);
 if stage_now is distinct from stage_before then
  last_index:=jsonb_array_length(coalesce(after->'stageHistory','[]'::jsonb))-1;
  if last_index>=0 then after:=jsonb_set(after,array['stageHistory',last_index::text,'worker'],to_jsonb(label),true);end if;
  if stage_now='WASHING' then perform jwpos_shared.start_work(p_outlet,oid,'wash',who,after,ts);end if;
  if stage_before='WASHING' and stage_now='DRYER' then perform jwpos_shared.complete_work(p_outlet,oid,'wash',who,after,ts);end if;
  if stage_before='IRON_QUEUE' and stage_now='PACKING' then perform jwpos_shared.complete_work(p_outlet,oid,'iron',who,after,ts);end if;
  update jwpos_shared.orders set snapshot=after,updated_at=ts where id=oid and outlet_id=p_outlet;
 elsif after->>'status'='HANDED_OVER' and before->>'status' is distinct from 'HANDED_OVER' then
  after:=after||jsonb_build_object('handedBy',label);update jwpos_shared.orders set snapshot=after,updated_at=ts where id=oid and outlet_id=p_outlet;
 end if;
 return after;
end $$;
revoke all on function jwpos_shared.order_with_worker(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.order_with_worker(uuid,jsonb) to authenticated;

-- Owner report, completion dates in WIB. Always include staff with zero rows.
create function jwpos_shared.owner_production(p_outlet uuid,p_month date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_month is null or p_month<>date_trunc('month',p_month)::date or p_month<date '1900-01-01' or p_month>date_trunc('month',now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_PERIOD';end if;
 with w as(select * from jwpos_shared.production_work where outlet_id=p_outlet and completed_at >= (p_month::timestamp at time zone 'Asia/Jakarta') and completed_at < ((p_month+interval '1 month')::timestamp at time zone 'Asia/Jakarta')),
 people as(select user_id actor_id from jwpos_shared.members where outlet_id=p_outlet union select actor_id from w where actor_id is not null),
 rows as(select p.actor_id,jwpos_shared.worker_label(p_outlet,p.actor_id) as label,l.employee_key,coalesce(m.active,true) as active,
 coalesce(sum(w.kg) filter(where w.kind='wash'),0) wash,coalesce(sum(w.kg) filter(where w.kind='iron'),0) iron,coalesce(sum(w.pieces) filter(where w.kind='wash'),0) pcs,count(w.order_id) jobs
 from people p left join w on w.actor_id=p.actor_id left join jwpos_shared.production_payroll_links l on l.outlet_id=p_outlet and l.actor_id=p.actor_id left join jwpos_shared.members m on m.outlet_id=p_outlet and m.user_id=p.actor_id group by p.actor_id,l.employee_key,m.active)
 select jsonb_build_object('outletId',p_outlet,'month',to_char(p_month,'YYYY-MM'),'workers',coalesce((select jsonb_agg(jsonb_build_object('actorId',actor_id,'label',label,'employeeKey',employee_key,'active',active,'washingKg',wash,'ironingKg',iron,'washingPieces',pcs,'jobs',jobs) order by label,actor_id) from rows),'[]'::jsonb),
 'unassigned',jsonb_build_object('washingKg',coalesce((select sum(kg) from w where actor_id is null and kind='wash'),0),'ironingKg',coalesce((select sum(kg) from w where actor_id is null and kind='iron'),0),'washingPieces',coalesce((select sum(pieces) from w where actor_id is null and kind='wash'),0),'jobs',(select count(*) from w where actor_id is null))) into result;
 return result;
end $$;
revoke all on function jwpos_shared.owner_production(uuid,date) from public,anon;
grant execute on function jwpos_shared.owner_production(uuid,date) to authenticated;
create function public.jwpos_owner_production(p_outlet uuid,p_month date) returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_production(p_outlet,p_month)$$;
revoke all on function public.jwpos_owner_production(uuid,date) from public,anon;
grant execute on function public.jwpos_owner_production(uuid,date) to authenticated;

create function jwpos_shared.link_payroll_worker(p_outlet uuid,p_employee_key text,p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_actor is null or not exists(select 1 from public.jw2_profiles where owner_id=who and outlet_id=p_outlet and employee_key=p_employee_key) then raise exception 'PROFILE_NOT_FOUND';end if;
 if not exists(select 1 from jwpos_shared.members where outlet_id=p_outlet and user_id=p_actor) and not exists(select 1 from jwpos_shared.production_work where outlet_id=p_outlet and actor_id=p_actor) then raise exception 'WORKER_NOT_FOUND';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 if exists(select 1 from jwpos_shared.production_payroll_links where outlet_id=p_outlet and actor_id=p_actor and employee_key<>p_employee_key) then raise exception 'WORKER_ALREADY_LINKED';end if;
 if exists(select 1 from jwpos_shared.production_payroll_links where outlet_id=p_outlet and employee_key=p_employee_key and actor_id<>p_actor) then raise exception 'PROFILE_ALREADY_LINKED';end if;
 insert into jwpos_shared.production_payroll_links(outlet_id,employee_key,actor_id) values(p_outlet,p_employee_key,p_actor)
 on conflict(outlet_id,employee_key) do update set actor_id=excluded.actor_id,updated_at=now();
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id,details) values(p_outlet,who,'link_payroll_worker',p_actor,jsonb_build_object('employeeKey',p_employee_key));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function jwpos_shared.link_payroll_worker(uuid,text,uuid) from public,anon;
grant execute on function jwpos_shared.link_payroll_worker(uuid,text,uuid) to authenticated;
create function public.jwpos_link_payroll_worker(p_outlet uuid,p_employee_key text,p_actor uuid) returns jsonb language sql security invoker set search_path='' as $$select jwpos_shared.link_payroll_worker(p_outlet,p_employee_key,p_actor)$$;
revoke all on function public.jwpos_link_payroll_worker(uuid,text,uuid) from public,anon;
grant execute on function public.jwpos_link_payroll_worker(uuid,text,uuid) to authenticated;

-- Backward-compatible wrapper. Checkout and payment behavior unchanged.
create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_action='close' and p_data ? 'expectedDay' and (p_data->>'expectedDay') is distinct from ((now() at time zone 'Asia/Jakarta')::date)::text then raise exception 'CLOSING_DAY_CHANGED: Hari sudah berganti. Periksa rekap hari ini sebelum closing.';end if;
 if p_action='qris_static' then return jwpos_shared.confirm_static_qris(p_outlet,p_data);end if;
 if p_action='checkout_prepare' then return jwpos_shared.prepare_checkout(p_outlet,p_data);end if;
 if p_action='checkout_drafts' then return jwpos_shared.list_checkout_drafts(p_outlet);end if;
 if p_action='get_with_drafts' then return jwpos_shared.command(p_outlet,'get',p_data)||jsonb_build_object('checkoutDrafts',jwpos_shared.list_checkout_drafts(p_outlet),'currentWorker',jwpos_shared.current_worker(p_outlet));end if;
 if p_action='checkout_finalize' then return jwpos_shared.finalize_checkout(p_outlet,p_data);end if;
 if p_action='order' then return jwpos_shared.order_with_worker(p_outlet,p_data);end if;
 if p_action='start_ironing' then return jwpos_shared.start_ironing(p_outlet,p_data);end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;
revoke all on function public.jwpos_sync(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_sync(uuid,text,jsonb) to authenticated;
commit;
