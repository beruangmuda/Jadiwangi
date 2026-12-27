begin;
-- An outlet-scoped private directory, independent of POS revenue and the
-- pending v18/v19/v20 feature migrations. No customer data in source control.
create table jwpos_shared.customer_directory(
 id uuid primary key default gen_random_uuid(),
 outlet_id uuid not null references public.jw2_outlets(id),
 display_name text not null check(length(btrim(display_name)) between 1 and 100),
 phone_normalized text check(phone_normalized is null or phone_normalized~'^628[0-9]{7,12}$'),
 phone_text text not null check(length(btrim(phone_text)) between 1 and 80),
 phone_status text generated always as(case when phone_normalized is not null then 'ready' else 'review' end) stored,
 name_key text generated always as(lower(btrim(display_name))) stored,
 phone_key text generated always as(coalesce(phone_normalized,btrim(phone_text))) stored,
 source text not null default 'import' check(source in('import','pos')),
 imported_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(outlet_id,name_key,phone_key)
);
create index jwpos_customer_directory_phone on jwpos_shared.customer_directory(outlet_id,phone_normalized) where phone_normalized is not null;
create index jwpos_customer_directory_names on jwpos_shared.customer_directory(outlet_id,name_key);
alter table jwpos_shared.customer_directory enable row level security;
revoke all on jwpos_shared.customer_directory from public,anon,authenticated;
-- Accept common formatted local mobile numbers. Never infer or fabricate
-- missing digits; the caller must explicitly resolve review-only numbers.
create function jwpos_shared.normalize_directory_phone(p_phone text) returns text
language plpgsql immutable security invoker set search_path='' as $$
declare n text;
begin
 if p_phone is null or p_phone !~ '^[+0-9[:space:]().-]+$' then return null;end if;
 n:=regexp_replace(p_phone,'[^0-9]','','g');
 if n like '0062%' then n:=substr(n,3);end if;
 if n like '6208%' then n:='62'||substr(n,4);
 elsif n like '08%' then n:='62'||substr(n,2);
 elsif n like '8%' then n:='62'||n;end if;
 return case when n~'^628[0-9]{7,12}$' then n else null end;
end $$;
revoke all on function jwpos_shared.normalize_directory_phone(text) from public,anon,authenticated;
-- Only scoped outlet users can search, only ready-to-use numbers are returned.
-- Search exact normalized phone or case-insensitive name, not a full contact
-- dump; names sharing one phone are preserved as distinct entries.
create function jwpos_shared.customer_search(p_outlet uuid,p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,'')));phone text;result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if length(needle)<2 then return '[]'::jsonb;end if;
 if length(needle)>100 then raise exception 'INVALID_QUERY';end if;
 phone:=jwpos_shared.normalize_directory_phone(p_query);
 if phone is null and needle~'^[+0-9[:space:]().-]+$' then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name,'phone',phone_normalized) order by name_key,id),'[]'::jsonb) into result
 from (select id,display_name,phone_normalized,name_key from jwpos_shared.customer_directory
 where outlet_id=p_outlet and phone_status='ready' and (case when phone is not null then phone_normalized=phone else strpos(name_key,needle)>0 end)
 order by name_key,id limit 25) q;
 return result;
end $$;
revoke all on function jwpos_shared.customer_search(uuid,text) from public,anon;
grant execute on function jwpos_shared.customer_search(uuid,text) to authenticated;
create function public.jwpos_customer_search(p_outlet uuid,p_query text) returns jsonb
language sql stable security invoker set search_path='' as $$select jwpos_shared.customer_search(p_outlet,p_query)$$;
revoke all on function public.jwpos_customer_search(uuid,text) from public,anon;
grant execute on function public.jwpos_customer_search(uuid,text) to authenticated;
commit;
