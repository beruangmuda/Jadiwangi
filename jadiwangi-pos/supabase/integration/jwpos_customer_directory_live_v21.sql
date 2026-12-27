begin;
-- Apply at the coordinated v20+ release. During pre-live testing don't
-- silently add synthetic POS contacts to the imported production directory.
-- Actual finalized orders update the directory; quote subtransactions rollback.
create function jwpos_shared.remember_order_customer() returns trigger
language plpgsql security definer set search_path='' as $$
declare n text;phone text;outlet_name text;
begin
 select name into outlet_name from public.jw2_outlets where id=new.outlet_id;
 n:=btrim(coalesce(new.snapshot->>'customer',''));
 phone:=jwpos_shared.normalize_directory_phone(new.snapshot->>'phone');
 if n='' or phone is null then return new;end if;
 if lower(btrim(outlet_name))='pulomas' then
  n:='Pulomas-'||btrim(regexp_replace(n,'^(Pulomas[[:space:]_:-]*)+','','i'));
 end if;
 if length(n)>100 or n='Pulomas-' then return new;end if;
 insert into jwpos_shared.customer_directory(outlet_id,display_name,phone_normalized,phone_text,source)
 values(new.outlet_id,n,phone,'+'||phone,'pos')
 on conflict(outlet_id,name_key,phone_key) do update set updated_at=now();
 return new;
end $$;
revoke all on function jwpos_shared.remember_order_customer() from public,anon,authenticated;
create trigger jwpos_remember_finalized_customer after insert on jwpos_shared.orders for each row execute function jwpos_shared.remember_order_customer();

-- Link Aja marking uses the server's private exact phone allowlist, never
-- the imported customer name or an unverified flag. No list of owner phones.
create or replace function jwpos_shared.customer_search(p_outlet uuid,p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,'')));phone text;result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if length(needle)<2 then return '[]'::jsonb;end if;
 if length(needle)>100 then raise exception 'INVALID_QUERY';end if;
 phone:=jwpos_shared.normalize_directory_phone(p_query);
 if phone is null and needle~'^[+0-9[:space:]().-]+$' then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name,'phone',phone_normalized,'ownerInternal',jwpos_shared.internal_contact_name(p_outlet,phone_normalized) is not null) order by name_key,id),'[]'::jsonb) into result
 from (select id,display_name,phone_normalized,name_key from jwpos_shared.customer_directory
 where outlet_id=p_outlet and phone_status='ready' and (case when phone is not null then phone_normalized=phone else strpos(name_key,needle)>0 end)
 order by name_key,id limit 25) q;
 return result;
end $$;
commit;
