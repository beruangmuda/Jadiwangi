-- Apply after v22, together with updated POS client. Exact normalized phone only;
-- archive paid after change + live server-confirmed money; monthly name aggregates excluded.
create function jwpos_shared.customer_loyalty_facts(p_outlet uuid,p_phone text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare r text:=jwpos_shared.role_for(p_outlet); own uuid; phone text:=jwpos_shared.normalize_directory_phone(p_phone); money bigint:=0; internal boolean:=false; out jsonb;
begin
 if auth.uid() is null or r is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_outlet;
 if phone is not null then
  internal:=jwpos_shared.internal_contact_name(p_outlet,phone) is not null;
  if not internal and exists(select 1 from jwpos_shared.customer_directory d where d.outlet_id=p_outlet and d.owner_id=own and d.phone_normalized=phone) then
   select coalesce((select sum(h.paid-h.change) from jwpos_shared.historical_receipts h where h.owner_id=own and h.phone_id=phone),0)+
          coalesce((select sum(p.amount) from jwpos_shared.live_order_payments p join jwpos_shared.customer_order_child c on c.order_id=p.order_id and c.outlet_id=p.outlet_id and c.owner_id=p.owner_id where p.owner_id=own and c.phone_id=phone and p.method in('cash','qris')),0) into money;
  end if;
 end if;
 out:=jsonb_build_object('loyal',not internal and money>10000000);
 if r in('owner','super_admin') then out:=out||jsonb_build_object('lifetimePaid',money);end if;
 return out;
end $$;
revoke all on function jwpos_shared.customer_loyalty_facts(uuid,text) from public,anon;
grant execute on function jwpos_shared.customer_loyalty_facts(uuid,text) to authenticated;

create function jwpos_shared.with_customer_loyalty(p_outlet uuid,s jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select (s-'loyal'-'lifetimePaid')||jwpos_shared.customer_loyalty_facts(p_outlet,s->>'phone')
$$;
revoke all on function jwpos_shared.with_customer_loyalty(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.with_customer_loyalty(uuid,jsonb) to authenticated;

create function jwpos_shared.with_customer_loyalty_array(p_outlet uuid,a jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$
 with s as materialized(select value,ordinality from jsonb_array_elements(coalesce(a,'[]'::jsonb)) with ordinality), facts as materialized(
 select phone,jwpos_shared.customer_loyalty_facts(p_outlet,phone) as data from (select distinct value->>'phone' as phone from s)x
 )
 select coalesce(jsonb_agg((s.value-'loyal'-'lifetimePaid')||f.data order by s.ordinality),'[]'::jsonb) from s join facts f on f.phone is not distinct from s.value->>'phone'
$$;
revoke all on function jwpos_shared.with_customer_loyalty_array(uuid,jsonb) from public,anon;
grant execute on function jwpos_shared.with_customer_loyalty_array(uuid,jsonb) to authenticated;

create or replace function jwpos_shared.customer_search(p_outlet uuid,p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare needle text:=lower(btrim(coalesce(p_query,'')));phone text;result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if length(needle)<2 then return '[]'::jsonb;end if;
 if length(needle)>100 then raise exception 'INVALID_QUERY';end if;
 phone:=jwpos_shared.normalize_directory_phone(p_query);
 if phone is null and needle~'^[+0-9[:space:]().-]+$' then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',display_name,'phone',phone_normalized,'ownerInternal',jwpos_shared.internal_contact_name(p_outlet,phone_normalized) is not null)||jwpos_shared.customer_loyalty_facts(p_outlet,phone_normalized) order by name_key,id),'[]'::jsonb) into result
 from (select id,display_name,phone_normalized,name_key from jwpos_shared.customer_directory
 where outlet_id=p_outlet and phone_status='ready' and (case when phone is not null then phone_normalized=phone else strpos(name_key,needle)>0 end)
 order by name_key,id limit 25) q;
 return result;
end $$;

create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_data ? 'expectedShiftId' and p_action in('create','order','qris_static','checkout_prepare','checkout_finalize','start_ironing','expense') then perform jwpos_shared.require_shift(p_outlet,(p_data->>'expectedShiftId')::uuid,(p_data->>'expectedDay')::date);end if;
 if p_action='close' then return jwpos_shared.close_with_report(p_outlet,p_data);end if;
 if p_action='qris_static' then return jwpos_shared.with_customer_loyalty(p_outlet,jwpos_shared.confirm_static_qris(p_outlet,p_data));end if;
 if p_action='checkout_prepare' then return jwpos_shared.with_customer_loyalty(p_outlet,jwpos_shared.prepare_checkout(p_outlet,p_data));end if;
 if p_action='checkout_drafts' then return jwpos_shared.with_customer_loyalty_array(p_outlet,jwpos_shared.list_checkout_drafts(p_outlet));end if;
 if p_action='get_with_drafts' then
  result:=jwpos_shared.command(p_outlet,'get',p_data);
  return result||jsonb_build_object('orders',jwpos_shared.with_customer_loyalty_array(p_outlet,result->'orders'),'checkoutDrafts',jwpos_shared.with_customer_loyalty_array(p_outlet,jwpos_shared.list_checkout_drafts(p_outlet)),'currentWorker',jwpos_shared.current_worker(p_outlet));
 end if;
 if p_action='checkout_finalize' then return jwpos_shared.with_customer_loyalty(p_outlet,jwpos_shared.finalize_checkout(p_outlet,p_data));end if;
 if p_action='order' then return jwpos_shared.with_customer_loyalty(p_outlet,jwpos_shared.order_with_worker(p_outlet,p_data));end if;
 if p_action='start_ironing' then return jwpos_shared.with_customer_loyalty(p_outlet,jwpos_shared.start_ironing(p_outlet,p_data));end if;
 if p_action='create' then return jwpos_shared.with_customer_loyalty(p_outlet,jwpos_shared.create_customer_legacy(p_outlet,p_data));end if;
 if p_action='get' then
  result:=jwpos_shared.command(p_outlet,p_action,p_data);
  return result||jsonb_build_object('orders',jwpos_shared.with_customer_loyalty_array(p_outlet,result->'orders'));
 end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;
