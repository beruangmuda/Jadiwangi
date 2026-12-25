-- Atomic POS staff provisioning. No owner or legacy staff identities are changed.
-- The reserved username domain is exclusively for Auth Admin-created POS users.
begin;
create table jwpos_shared.staff_identities(
 user_id uuid primary key references auth.users(id),
 username text unique not null check(username~'^[a-z0-9][a-z0-9_-]{2,31}$'),
 request_id uuid unique not null,
 created_by uuid not null references auth.users(id),
 created_outlet uuid not null references public.jw2_outlets(id),
 created_role text not null check(created_role in('pegawai','super_admin')),
 created_at timestamptz not null default now()
);
alter table jwpos_shared.staff_identities enable row level security;
revoke all on jwpos_shared.staff_identities from public,anon,authenticated;
-- Explicit actor check used ONLY from private functions. The actor is supplied by authenticated
-- Auth Admin provisioning metadata (not raw_user_meta_data), never by the client body.
create function jwpos_shared.staff_actor_role(p_actor uuid,p_outlet uuid) returns text language sql stable security invoker set search_path='' as $$
 select case when p_actor is null then null
 when exists(select 1 from public.jw2_outlets o join public.jw2_owner_access a on a.owner_id=o.owner_id where o.id=p_outlet and o.owner_id=p_actor) then 'owner'
 else (select m.role from jwpos_shared.members m join public.jw2_outlets o on o.id=m.outlet_id join public.jw2_owner_access a on a.owner_id=o.owner_id where m.outlet_id=p_outlet and m.user_id=p_actor and m.active) end
$$;
revoke all on function jwpos_shared.staff_actor_role(uuid,uuid) from public,anon,authenticated;

create function jwpos_shared.staff_auth_insert() returns trigger language plpgsql security definer set search_path='' as $$
declare meta jsonb; who uuid; outid uuid; rq uuid; new_role text; uname text; r text;
begin
 -- Don't touch existing normal Auth workflows. Never accept reserved addresses from public signup.
 if lower(coalesce(new.email,'')) not like '%@pos.jadiwangi.invalid' then return new; end if;
 -- GoTrue Admin createUser inserts the Auth row, then updates app_metadata
 -- within that same transaction. Read the FINAL row at deferred constraint time.
 select u.raw_app_meta_data->'jwpos_provision_v1' into meta from auth.users u where u.id=new.id;
 if meta is null or jsonb_typeof(meta)<>'object' then raise exception 'INVALID_POS_PROVISION'; end if;
 who:=(meta->>'actor')::uuid;outid:=(meta->>'outletId')::uuid;rq:=(meta->>'requestId')::uuid;
 new_role:=meta->>'role';uname:=meta->>'username';
 if who is null or outid is null or rq is null or uname is null or uname!~'^[a-z0-9][a-z0-9_-]{2,31}$'
 or lower(new.email)<>uname||'@pos.jadiwangi.invalid' or new_role is null or new_role not in('pegawai','super_admin') then
  raise exception 'INVALID_POS_PROVISION';
 end if;
 -- Existing membership operations use the same outlet lock; role is checked again in the
 -- actual Auth insertion transaction, after the preflight. Failure rolls back the Auth user.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(outid::text,0));
 r:=jwpos_shared.staff_actor_role(who,outid);
 if r is null or r not in('owner','super_admin') or (r='super_admin' and new_role<>'pegawai') then
  raise exception 'POS_PROVISION_FORBIDDEN' using errcode='42501';
 end if;
 insert into jwpos_shared.staff_identities(user_id,username,request_id,created_by,created_outlet,created_role) values(new.id,uname,rq,who,outid,new_role);
 insert into jwpos_shared.members(outlet_id,user_id,role,active) values(outid,new.id,new_role,true);
 insert into jwpos_shared.audit(outlet_id,actor,action,record_id) values(outid,who,'staff_account_created',new.id);
 return new;
end $$;
revoke all on function jwpos_shared.staff_auth_insert() from public,anon,authenticated;
create constraint trigger jwpos_staff_auth_insert after insert on auth.users deferrable initially deferred for each row execute function jwpos_shared.staff_auth_insert();
-- Keep the reserved login mapping immutable; ordinary email updates remain unaffected.
create function jwpos_shared.staff_auth_email_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if lower(coalesce(old.email,'')) is distinct from lower(coalesce(new.email,'')) and
 (lower(coalesce(old.email,'')) like '%@pos.jadiwangi.invalid' or lower(coalesce(new.email,'')) like '%@pos.jadiwangi.invalid') then raise exception 'POS_USERNAME_IMMUTABLE'; end if;
 return new;
end $$;
revoke all on function jwpos_shared.staff_auth_email_guard() from public,anon,authenticated;
create trigger jwpos_staff_auth_email_guard before update of email on auth.users for each row execute function jwpos_shared.staff_auth_email_guard();

create function jwpos_shared.staff_accounts(p_outlet uuid,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare who uuid:=auth.uid(); r text; uname text; rq uuid; wanted text; target uuid; enabled boolean; ident jwpos_shared.staff_identities%rowtype; m jwpos_shared.members%rowtype;
begin
 r:=jwpos_shared.staff_actor_role(who,p_outlet);
 if who is null or r is null or r not in('owner','super_admin') then raise exception 'POS_ACCOUNT_FORBIDDEN' using errcode='42501';end if;
 if p_action='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('userId',m.user_id,'username',i.username,'legacy',i.user_id is null,'role',m.role,'active',m.active) order by coalesce(i.username,m.user_id::text))
   from jwpos_shared.members m left join jwpos_shared.staff_identities i on i.user_id=m.user_id where m.outlet_id=p_outlet),'[]'::jsonb);
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 r:=jwpos_shared.staff_actor_role(who,p_outlet);
 if r is null or r not in('owner','super_admin') then raise exception 'POS_ACCOUNT_FORBIDDEN' using errcode='42501';end if;
 if p_action='prepare' then
  uname:=lower(trim(coalesce(p_data->>'username','')));rq:=(p_data->>'requestId')::uuid;wanted:=p_data->>'role';
  if uname!~'^[a-z0-9][a-z0-9_-]{2,31}$' or rq is null or wanted is null or wanted not in('pegawai','super_admin') then raise exception 'INVALID_POS_ACCOUNT';end if;
  if r='super_admin' and wanted<>'pegawai' then raise exception 'POS_ACCOUNT_FORBIDDEN' using errcode='42501';end if;
  select * into ident from jwpos_shared.staff_identities where username=uname or request_id=rq limit 1;
  if found then
   -- No password change and no reactivation on a response retry.
   if ident.username=uname and ident.request_id=rq and ident.created_by=who and ident.created_outlet=p_outlet and ident.created_role=wanted then
    return jsonb_build_object('alreadyCreated',true);
   end if;
   raise exception 'USERNAME_UNAVAILABLE';
  end if;
  if exists(select 1 from auth.users where lower(email)=uname||'@pos.jadiwangi.invalid') then raise exception 'USERNAME_UNAVAILABLE';end if;
  return jsonb_build_object('alreadyCreated',false);
 elsif p_action='active' then
  target:=(p_data->>'userId')::uuid;
  if target is null or target=who or jsonb_typeof(p_data->'active') is distinct from 'boolean' then raise exception 'INVALID_POS_ACCOUNT';end if;
  enabled:=(p_data->>'active')::boolean;
  select * into m from jwpos_shared.members where outlet_id=p_outlet and user_id=target for update;
  if not found or (r='super_admin' and m.role<>'pegawai') then raise exception 'POS_ACCOUNT_FORBIDDEN' using errcode='42501';end if;
  if m.active is distinct from enabled then
   update jwpos_shared.members set active=enabled,updated_at=now() where outlet_id=p_outlet and user_id=target;
   insert into jwpos_shared.audit(outlet_id,actor,action,record_id) values(p_outlet,who,case when enabled then 'staff_account_enabled' else 'staff_account_disabled' end,target);
  end if;
  return jsonb_build_object('ok',true);
 else raise exception 'UNKNOWN_POS_ACCOUNT_ACTION'; end if;
end $$;
revoke all on function jwpos_shared.staff_accounts(uuid,text,jsonb) from public,anon;
grant execute on function jwpos_shared.staff_accounts(uuid,text,jsonb) to authenticated;
create function public.jwpos_staff_accounts(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select jwpos_shared.staff_accounts(p_outlet,p_action,p_data) $$;
revoke all on function public.jwpos_staff_accounts(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_staff_accounts(uuid,text,jsonb) to authenticated;
commit;
