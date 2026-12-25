-- Owner-only password reset. Auth Admin updateUserById writes the hash and trusted
-- app metadata in one transaction; the deferred trigger rechecks authorization and audits.
begin;
create table jwpos_shared.staff_password_reset_requests(
 request_id uuid primary key,
 target_user uuid not null references auth.users(id),
 owner_id uuid not null references auth.users(id),
 outlet_id uuid not null references public.jw2_outlets(id),
 attempt_id uuid not null,
 claimed_at timestamptz not null default now(),
 completed_at timestamptz
);
create index staff_password_reset_target_idx on jwpos_shared.staff_password_reset_requests(target_user,claimed_at desc) where completed_at is null;
alter table jwpos_shared.staff_password_reset_requests enable row level security;
revoke all on jwpos_shared.staff_password_reset_requests from public,anon,authenticated;
-- Serialize membership changes with the reset's final authorization. This does NOT
-- alter or remove any membership; it adds a per-user transaction lock.
create function jwpos_shared.staff_reset_membership_lock() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jwpos-reset:'||old.user_id::text,0));return old;
 elsif tg_op='UPDATE' and old.user_id<>new.user_id then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jwpos-reset:'||least(old.user_id,new.user_id)::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jwpos-reset:'||greatest(old.user_id,new.user_id)::text,0));return new;
 else
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jwpos-reset:'||new.user_id::text,0));return new;
 end if;
end $$;
revoke all on function jwpos_shared.staff_reset_membership_lock() from public,anon,authenticated;
create trigger jwpos_staff_reset_membership_lock before insert or update or delete on jwpos_shared.members for each row execute function jwpos_shared.staff_reset_membership_lock();

create function jwpos_shared.staff_reset_owner_ok(p_actor uuid,p_outlet uuid,p_target uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(p_actor is not null and p_target is not null and p_actor<>p_target
 and exists(select 1 from public.jw2_owner_access a join public.jw2_outlets o on o.owner_id=a.owner_id where a.owner_id=p_actor and o.id=p_outlet)
 and not exists(select 1 from public.jw2_owner_access a where a.owner_id=p_target)
 and exists(select 1 from jwpos_shared.staff_identities i join public.jw2_outlets o on o.id=i.created_outlet join auth.users u on u.id=i.user_id
  where i.user_id=p_target and o.owner_id=p_actor and lower(u.email)=i.username||'@pos.jadiwangi.invalid')
 and exists(select 1 from jwpos_shared.members m where m.outlet_id=p_outlet and m.user_id=p_target)
 and not exists(select 1 from jwpos_shared.members m join public.jw2_outlets o on o.id=m.outlet_id where m.user_id=p_target and o.owner_id is distinct from p_actor),false)
$$;
revoke all on function jwpos_shared.staff_reset_owner_ok(uuid,uuid,uuid) from public,anon,authenticated;

-- Claim one short-lived reset attempt. Replays use the same request ID, and an
-- expired/abandoned claim can be retried without changing another account.
create function jwpos_shared.staff_password_reset(p_outlet uuid,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare who uuid:=auth.uid(); target uuid; rq uuid; attempt uuid; r jwpos_shared.staff_password_reset_requests%rowtype;
begin
 if who is null or jwpos_shared.staff_actor_role(who,p_outlet) is distinct from 'owner' then raise exception 'POS_RESET_FORBIDDEN' using errcode='42501'; end if;
 target:=(p_data->>'userId')::uuid;rq:=(p_data->>'requestId')::uuid;attempt:=(p_data->>'attemptId')::uuid;
 if target is null or rq is null or attempt is null then raise exception 'INVALID_RESET';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jwpos-reset:'||target::text,0));
 if not jwpos_shared.staff_reset_owner_ok(who,p_outlet,target) then raise exception 'POS_RESET_FORBIDDEN' using errcode='42501';end if;
 select * into r from jwpos_shared.staff_password_reset_requests where request_id=rq for update;
 if found and (r.target_user<>target or r.owner_id<>who or r.outlet_id<>p_outlet) then raise exception 'POS_RESET_FORBIDDEN' using errcode='42501';end if;
 if r.completed_at is not null then return jsonb_build_object('state','completed');end if;
 if p_action='status' then return jsonb_build_object('state',case when r.request_id is null then 'missing' else 'pending' end);end if;
 if p_action='release' then
  -- Only a definite failed Auth request is released by Edge. A late attempt will fail the trigger.
  if r.request_id is not null and r.attempt_id=attempt then delete from jwpos_shared.staff_password_reset_requests where request_id=rq and completed_at is null;end if;
  return jsonb_build_object('state','released');
 elsif p_action is distinct from 'claim' then raise exception 'INVALID_RESET';end if;
 if exists(select 1 from jwpos_shared.staff_password_reset_requests x where x.target_user=target and x.completed_at is null and x.claimed_at>clock_timestamp()-interval '5 minutes') then return jsonb_build_object('state','pending');end if;
 if r.request_id is null then
  insert into jwpos_shared.staff_password_reset_requests(request_id,target_user,owner_id,outlet_id,attempt_id) values(rq,target,who,p_outlet,attempt);
 else
  update jwpos_shared.staff_password_reset_requests set attempt_id=attempt,claimed_at=now() where request_id=rq;
 end if;
 return jsonb_build_object('state','claimed');
end $$;
revoke all on function jwpos_shared.staff_password_reset(uuid,text,jsonb) from public,anon;
grant execute on function jwpos_shared.staff_password_reset(uuid,text,jsonb) to authenticated;
create function public.jwpos_staff_password_reset(p_outlet uuid,p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$ select jwpos_shared.staff_password_reset(p_outlet,p_action,p_data) $$;
revoke all on function public.jwpos_staff_password_reset(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_staff_password_reset(uuid,text,jsonb) to authenticated;

create function jwpos_shared.staff_reset_auth_update() returns trigger language plpgsql security definer set search_path='' as $$
declare meta jsonb;who uuid;outid uuid;rq uuid;attempt uuid;target uuid:=new.id;r jwpos_shared.staff_password_reset_requests%rowtype;
begin
 -- GoTrue adminUserUpdate writes the password first then app_metadata in the same transaction.
 -- Use trusted metadata (not user_metadata) and recheck the final row at commit.
 select u.raw_app_meta_data->'jwpos_staff_reset_v1' into meta from auth.users u where u.id=target;
 if meta is null or jsonb_typeof(meta)<>'object' then raise exception 'INVALID_RESET';end if;
 who:=(meta->>'actor')::uuid;outid:=(meta->>'outletId')::uuid;rq:=(meta->>'requestId')::uuid;attempt:=(meta->>'attemptId')::uuid;
 if who is null or outid is null or rq is null or attempt is null then raise exception 'INVALID_RESET';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('jwpos-reset:'||target::text,0));
 if not jwpos_shared.staff_reset_owner_ok(who,outid,target) then raise exception 'POS_RESET_FORBIDDEN' using errcode='42501';end if;
 select * into r from jwpos_shared.staff_password_reset_requests where request_id=rq for update;
 if not found or r.target_user<>target or r.owner_id<>who or r.outlet_id<>outid or r.attempt_id<>attempt or r.completed_at is not null or r.claimed_at<=clock_timestamp()-interval '5 minutes' then raise exception 'INVALID_RESET';end if;
 update jwpos_shared.staff_password_reset_requests set completed_at=now() where request_id=rq;
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id) values(outid,who,'staff_password_reset',target);
 return new;
end $$;
revoke all on function jwpos_shared.staff_reset_auth_update() from public,anon,authenticated;
create constraint trigger jwpos_staff_reset_auth_update after update on auth.users deferrable initially deferred for each row
 when (new.raw_app_meta_data->'jwpos_staff_reset_v1' is not null and old.raw_app_meta_data->'jwpos_staff_reset_v1' is distinct from new.raw_app_meta_data->'jwpos_staff_reset_v1')
 execute function jwpos_shared.staff_reset_auth_update();
commit;
