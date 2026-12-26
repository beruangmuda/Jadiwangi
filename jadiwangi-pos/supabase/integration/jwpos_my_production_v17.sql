begin;
-- Staff-facing projection of completed work. The caller cannot supply a worker ID.
create function jwpos_shared.my_production(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid();d date:=(now() at time zone 'Asia/Jakarta')::date; m date:=date_trunc('month',d)::date;result jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 with w as(select kind,kg,pieces,completed_at >= (d::timestamp at time zone 'Asia/Jakarta') as is_today
 from jwpos_shared.production_work where outlet_id=p_outlet and actor_id=who
 and completed_at >= (m::timestamp at time zone 'Asia/Jakarta')
 and completed_at < ((d+1)::timestamp at time zone 'Asia/Jakarta'))
 select jsonb_build_object('outletId',p_outlet,'day',to_char(d,'YYYY-MM-DD'),'month',to_char(m,'YYYY-MM'),
 'today',jsonb_build_object('washingKg',coalesce(sum(kg) filter(where kind='wash' and is_today),0),'ironingKg',coalesce(sum(kg) filter(where kind='iron' and is_today),0),'washingPieces',coalesce(sum(pieces) filter(where kind='wash' and is_today),0)),
 'monthToDate',jsonb_build_object('washingKg',coalesce(sum(kg) filter(where kind='wash'),0),'ironingKg',coalesce(sum(kg) filter(where kind='iron'),0),'washingPieces',coalesce(sum(pieces) filter(where kind='wash'),0))) into result from w;
 return result;
end $$;
revoke all on function jwpos_shared.my_production(uuid) from public,anon;
grant execute on function jwpos_shared.my_production(uuid) to authenticated;
create function public.jwpos_my_production(p_outlet uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select jwpos_shared.my_production(p_outlet)$$;
revoke all on function public.jwpos_my_production(uuid) from public,anon;
grant execute on function public.jwpos_my_production(uuid) to authenticated;
commit;
