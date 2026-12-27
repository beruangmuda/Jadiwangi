begin;
-- Canonical customer identity is the normalized mobile number within the
-- business owner's account (not a name or a duplicate contact row). Child
-- records retain outlet scope so one branch never sees another's records.
create table jwpos_shared.customer_phone_parent(
 owner_id uuid not null references auth.users(id),
 phone_id text not null check(phone_id~'^628[0-9]{7,12}$'),
 created_at timestamptz not null default now(),
 primary key(owner_id,phone_id)
);
alter table jwpos_shared.customer_phone_parent enable row level security;
revoke all on jwpos_shared.customer_phone_parent from public,anon,authenticated;
alter table jwpos_shared.customer_directory add column owner_id uuid;
update jwpos_shared.customer_directory d set owner_id=o.owner_id from public.jw2_outlets o where o.id=d.outlet_id;
alter table jwpos_shared.customer_directory alter column owner_id set not null;
insert into jwpos_shared.customer_phone_parent(owner_id,phone_id)
select distinct owner_id,phone_normalized from jwpos_shared.customer_directory where phone_normalized is not null on conflict do nothing;
alter table jwpos_shared.customer_directory add constraint customer_directory_owner_scope_fk foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id);
alter table jwpos_shared.customer_directory add constraint customer_directory_parent_fk foreign key(owner_id,phone_normalized) references jwpos_shared.customer_phone_parent(owner_id,phone_id);
-- A review-only contact has NULL normalized phone, hence no guessed parent.
create function jwpos_shared.attach_directory_parent() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select owner_id into strict new.owner_id from public.jw2_outlets where id=new.outlet_id;
 if new.phone_normalized is not null then
  insert into jwpos_shared.customer_phone_parent(owner_id,phone_id) values(new.owner_id,new.phone_normalized) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function jwpos_shared.attach_directory_parent() from public,anon,authenticated;
create trigger customer_directory_parent before insert or update of owner_id,outlet_id,phone_normalized on jwpos_shared.customer_directory
 for each row execute function jwpos_shared.attach_directory_parent();

-- A real POS order carries its phone and immutable receipt ID; the live
-- trigger is intentionally staged in v22 after v21 to avoid test contacts.
create table jwpos_shared.customer_order_child(
 order_id uuid primary key references jwpos_shared.orders(id) on delete cascade,
 outlet_id uuid not null,
 owner_id uuid not null,
 phone_id text not null,
 linked_at timestamptz not null default now(),
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id),
 foreign key(owner_id,phone_id) references jwpos_shared.customer_phone_parent(owner_id,phone_id)
);
create index customer_order_parent_idx on jwpos_shared.customer_order_child(owner_id,phone_id,outlet_id);
alter table jwpos_shared.customer_order_child enable row level security;
revoke all on jwpos_shared.customer_order_child from public,anon,authenticated;

-- Historical reports contain only labels, not phones. A unique exact name
-- match is an explicitly unverified candidate, not a proven customer link.
-- Same name in a month or multiple directory phones is ambiguous.
create table jwpos_shared.customer_history_phone_link(
 outlet_id uuid not null,
 owner_id uuid not null,
 month date not null,
 source_rank integer not null,
 link_status text not null check(link_status in('candidate','ambiguous','unmatched','verified')),
 candidate_count integer not null default 0 check(candidate_count>=0),
 duplicate_name_in_month boolean not null default false,
 candidate_phone text,
 linked_phone text,
 confirmed_at timestamptz,
 confirmed_by uuid references auth.users(id),
 checked_at timestamptz not null default now(),
 primary key(outlet_id,month,source_rank),
 foreign key(outlet_id,month,source_rank) references jwpos_shared.historical_customer_monthly(outlet_id,month,source_rank) on delete cascade,
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id),
 foreign key(owner_id,candidate_phone) references jwpos_shared.customer_phone_parent(owner_id,phone_id),
 foreign key(owner_id,linked_phone) references jwpos_shared.customer_phone_parent(owner_id,phone_id),
 check((link_status='verified')=(linked_phone is not null and confirmed_at is not null and confirmed_by is not null)),
 check(link_status='verified' or (linked_phone is null and confirmed_at is null and confirmed_by is null)),
 check(link_status<>'candidate' or (candidate_phone is not null and candidate_count=1 and not duplicate_name_in_month)),
 check(link_status not in('ambiguous','unmatched') or candidate_phone is null)
);
create index historical_phone_candidate_idx on jwpos_shared.customer_history_phone_link(owner_id,candidate_phone,outlet_id) where candidate_phone is not null;
create index historical_phone_linked_idx on jwpos_shared.customer_history_phone_link(owner_id,linked_phone,outlet_id) where linked_phone is not null;
alter table jwpos_shared.customer_history_phone_link enable row level security;
revoke all on jwpos_shared.customer_history_phone_link from public,anon,authenticated;

-- Refresh from exact normalized source labels. Never rewrite a manual
-- verified link. This read of labels does not change/report cash or loyalty.
create function jwpos_shared.refresh_customer_history_links(p_outlet uuid) returns void
language plpgsql security definer set search_path='' as $$
declare own uuid;
begin
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 with names as (
  select regexp_replace(name_key,'^pulomas[[:space:]_:-]*','','i') as k,count(distinct phone_normalized)::int n,min(phone_normalized) as only_phone
  from jwpos_shared.customer_directory where outlet_id=p_outlet and phone_normalized is not null group by 1
 ), rows as (
  select h.month,h.source_rank,h.name_key,count(*) over(partition by h.month,h.name_key)>1 as shared
  from jwpos_shared.historical_customer_monthly h where h.outlet_id=p_outlet
 ), matched as (
  select r.month,r.source_rank,r.shared,coalesce(n.n,0) as candidates,
  case when n.n=1 and not r.shared then n.only_phone else null end as phone,
  case when r.shared or n.n>1 then 'ambiguous' when n.n=1 then 'candidate' else 'unmatched' end as status
  from rows r left join names n on r.name_key=n.k
 )
 insert into jwpos_shared.customer_history_phone_link as l(outlet_id,owner_id,month,source_rank,link_status,candidate_count,duplicate_name_in_month,candidate_phone)
 select p_outlet,own,month,source_rank,status,candidates,shared,phone from matched
 on conflict(outlet_id,month,source_rank) do update set link_status=excluded.link_status,candidate_count=excluded.candidate_count,
 duplicate_name_in_month=excluded.duplicate_name_in_month,candidate_phone=excluded.candidate_phone,checked_at=now()
 where l.link_status<>'verified';
end $$;
revoke all on function jwpos_shared.refresh_customer_history_links(uuid) from public,anon,authenticated;
-- Each import batch refreshes affected outlets only once (not per row).
create function jwpos_shared.refresh_history_after_rows() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record;
begin
 for r in select distinct outlet_id from new_history_rows loop perform jwpos_shared.refresh_customer_history_links(r.outlet_id);end loop;
 return null;
end $$;
revoke all on function jwpos_shared.refresh_history_after_rows() from public,anon,authenticated;
create trigger customer_history_refresh after insert on jwpos_shared.historical_customer_monthly referencing new table as new_history_rows
 for each statement execute function jwpos_shared.refresh_history_after_rows();
create function jwpos_shared.refresh_history_after_import_names() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record;
begin
 for r in select distinct outlet_id from new_directory_rows where source='import' loop perform jwpos_shared.refresh_customer_history_links(r.outlet_id);end loop;
 return null;
end $$;
revoke all on function jwpos_shared.refresh_history_after_import_names() from public,anon,authenticated;
create trigger customer_directory_history_refresh after insert on jwpos_shared.customer_directory referencing new table as new_directory_rows
 for each statement execute function jwpos_shared.refresh_history_after_import_names();

-- Explicit owner-only confirmation. The phone must be an established
-- directory parent within this outlet; it is never inferred by the RPC.
create function jwpos_shared.confirm_history_phone(p_outlet uuid,p_month date,p_rank integer,p_phone text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare own uuid;phone text:=jwpos_shared.normalize_directory_phone(p_phone);
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 if phone is null or not exists(select 1 from jwpos_shared.customer_directory where outlet_id=p_outlet and owner_id=own and phone_normalized=phone) then raise exception 'CUSTOMER_PHONE_NOT_REGISTERED';end if;
 perform jwpos_shared.refresh_customer_history_links(p_outlet);
 if exists(select 1 from jwpos_shared.customer_history_phone_link where outlet_id=p_outlet and month=p_month and source_rank=p_rank and link_status='verified' and linked_phone is distinct from phone) then raise exception 'ALREADY_LINKED_REVIEW_REQUIRED';end if;
 update jwpos_shared.customer_history_phone_link set link_status='verified',linked_phone=phone,confirmed_at=coalesce(confirmed_at,now()),confirmed_by=coalesce(confirmed_by,auth.uid())
 where outlet_id=p_outlet and month=p_month and source_rank=p_rank;
 if not found then raise exception 'HISTORICAL_ROW_NOT_FOUND';end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function jwpos_shared.confirm_history_phone(uuid,date,integer,text) from public,anon;
grant execute on function jwpos_shared.confirm_history_phone(uuid,date,integer,text) to authenticated;
create function public.jwpos_owner_confirm_history_phone(p_outlet uuid,p_month date,p_rank integer,p_phone text) returns jsonb
language sql security invoker set search_path='' as $$select jwpos_shared.confirm_history_phone(p_outlet,p_month,p_rank,p_phone)$$;
revoke all on function public.jwpos_owner_confirm_history_phone(uuid,date,integer,text) from public,anon;
grant execute on function public.jwpos_owner_confirm_history_phone(uuid,date,integer,text) to authenticated;

-- A customer detail view may read normalized phone ID, outlet-scoped aliases
-- and child records. Verified history and the name-match candidates stay
-- separate. Nominal historic order data is never presented as received cash.
create function jwpos_shared.owner_customer_profile(p_outlet uuid,p_phone text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare own uuid;phone text:=jwpos_shared.normalize_directory_phone(p_phone);result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 if phone is null or not exists(select 1 from jwpos_shared.customer_phone_parent where owner_id=own and phone_id=phone) then return null;end if;
 if not exists(select 1 from jwpos_shared.customer_directory where outlet_id=p_outlet and owner_id=own and phone_normalized=phone) and
 not exists(select 1 from jwpos_shared.customer_order_child where outlet_id=p_outlet and owner_id=own and phone_id=phone) then return null;end if;
 with links as (
  select h.month,h.source_rank,h.customer_name,h.total_transactions,h.total_nominal,l.link_status,l.linked_phone,l.candidate_phone
  from jwpos_shared.customer_history_phone_link l join jwpos_shared.historical_customer_monthly h using(outlet_id,month,source_rank)
  where l.outlet_id=p_outlet and l.owner_id=own and (l.linked_phone=phone or (l.link_status='candidate' and l.candidate_phone=phone))
 ), ord as (
  select o.id,o.snapshot s from jwpos_shared.customer_order_child c join jwpos_shared.orders o on o.id=c.order_id and o.outlet_id=c.outlet_id
  where c.owner_id=own and c.outlet_id=p_outlet and c.phone_id=phone and o.snapshot->>'status'<>'CANCELLED'
 )
 select jsonb_build_object('outletId',p_outlet,'phoneId',phone,
  'names',coalesce((select jsonb_agg(display_name order by name_key) from jwpos_shared.customer_directory where owner_id=own and outlet_id=p_outlet and phone_normalized=phone),'[]'::jsonb),
  'liveOrders',(select count(*) from ord),
  'liveOrderDetails',coalesce((select jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','createdAt',s->>'createdAt','status',s->>'status','payment',s->>'payment','method',s->>'method','total',(s->>'total')::bigint) order by (s->>'createdAt')::timestamptz desc,id) from (select * from ord order by (s->>'createdAt')::timestamptz desc,id limit 25) r),'[]'::jsonb),
  'liveReceived',coalesce((select sum((s->>'total')::bigint) from ord where s->>'payment'='PAID' and coalesce(s->>'method','')<>'owner_internal'),0),
  'historicalVerified',coalesce((select jsonb_agg(jsonb_build_object('month',to_char(month,'YYYY-MM'),'rank',source_rank,'name',customer_name,'transactions',total_transactions,'nominal',total_nominal) order by month desc,source_rank) from links where link_status='verified' and linked_phone=phone),'[]'::jsonb),
  'historicalCandidates',coalesce((select jsonb_agg(jsonb_build_object('month',to_char(month,'YYYY-MM'),'rank',source_rank,'name',customer_name,'transactions',total_transactions,'nominal',total_nominal) order by month desc,source_rank) from links where link_status='candidate' and candidate_phone=phone),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function jwpos_shared.owner_customer_profile(uuid,text) from public,anon;
grant execute on function jwpos_shared.owner_customer_profile(uuid,text) to authenticated;
create function public.jwpos_owner_customer_profile(p_outlet uuid,p_phone text) returns jsonb
language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_customer_profile(p_outlet,p_phone)$$;
revoke all on function public.jwpos_owner_customer_profile(uuid,text) from public,anon;
grant execute on function public.jwpos_owner_customer_profile(uuid,text) to authenticated;

-- Backfill exact alias parents and candidates for existing imported data.
do $$ declare r record;begin
 for r in select distinct outlet_id from jwpos_shared.historical_customer_monthly loop perform jwpos_shared.refresh_customer_history_links(r.outlet_id);end loop;
end $$;
commit;
