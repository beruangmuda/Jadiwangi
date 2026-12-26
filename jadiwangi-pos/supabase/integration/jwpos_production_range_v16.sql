begin;
-- Owner-only range report; inclusive WIB completion dates. Existing monthly payroll RPC unchanged.
create function jwpos_shared.owner_production_range(p_outlet uuid,p_start date,p_end date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>(now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_PERIOD';end if;
 with w as(select * from jwpos_shared.production_work where outlet_id=p_outlet and completed_at >= (p_start::timestamp at time zone 'Asia/Jakarta') and completed_at < ((p_end+1)::timestamp at time zone 'Asia/Jakarta')),
 people as(select user_id actor_id from jwpos_shared.members where outlet_id=p_outlet union select actor_id from w where actor_id is not null),
 rows as(select p.actor_id,jwpos_shared.worker_label(p_outlet,p.actor_id) as label,l.employee_key,coalesce(m.active,true) as active,
 coalesce(sum(w.kg) filter(where w.kind='wash'),0) wash,coalesce(sum(w.kg) filter(where w.kind='iron'),0) iron,coalesce(sum(w.pieces) filter(where w.kind='wash'),0) pcs,count(w.order_id) jobs
 from people p left join w on w.actor_id=p.actor_id left join jwpos_shared.production_payroll_links l on l.outlet_id=p_outlet and l.actor_id=p.actor_id left join jwpos_shared.members m on m.outlet_id=p_outlet and m.user_id=p.actor_id group by p.actor_id,l.employee_key,m.active)
 select jsonb_build_object('outletId',p_outlet,'start',to_char(p_start,'YYYY-MM-DD'),'end',to_char(p_end,'YYYY-MM-DD'),'workers',coalesce((select jsonb_agg(jsonb_build_object('actorId',actor_id,'label',label,'employeeKey',employee_key,'active',active,'washingKg',wash,'ironingKg',iron,'washingPieces',pcs,'jobs',jobs) order by label,actor_id) from rows),'[]'::jsonb),
 'unassigned',jsonb_build_object('washingKg',coalesce((select sum(kg) from w where actor_id is null and kind='wash'),0),'ironingKg',coalesce((select sum(kg) from w where actor_id is null and kind='iron'),0),'washingPieces',coalesce((select sum(pieces) from w where actor_id is null and kind='wash'),0),'jobs',(select count(*) from w where actor_id is null))) into result;
 return result;
end $$;
revoke all on function jwpos_shared.owner_production_range(uuid,date,date) from public,anon;
grant execute on function jwpos_shared.owner_production_range(uuid,date,date) to authenticated;
create function public.jwpos_owner_production_range(p_outlet uuid,p_start date,p_end date) returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_production_range(p_outlet,p_start,p_end)$$;
revoke all on function public.jwpos_owner_production_range(uuid,date,date) from public,anon;
grant execute on function public.jwpos_owner_production_range(uuid,date,date) to authenticated;

commit;
