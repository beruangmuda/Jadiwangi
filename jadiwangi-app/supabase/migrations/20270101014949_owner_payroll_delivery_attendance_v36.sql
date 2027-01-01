-- Owner-only payroll input from official POS notes and morning shift starts.
-- No transactions/payroll records are created or changed by this read RPC.
create or replace function jwpos_shared.owner_payroll_activity(p_outlet uuid,p_employee_key text,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Jakarta')::date; first_day date; last_day date; result jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' or not exists(select 1 from public.jw2_outlets o where o.id=p_outlet and o.owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_employee_key is null or length(trim(p_employee_key)) not between 1 and 160 or p_month is null or extract(day from p_month)<>1 or p_month<date '1900-01-01' or p_month>today then raise exception 'INVALID_PERIOD';end if;
 first_day:=greatest(p_month,date '2027-01-01'); last_day:=least(today,(p_month+interval '1 month - 1 day')::date);
 with actors as materialized (
  select distinct actor_id from jwpos_shared.production_payroll_links
  where outlet_id=p_outlet and employee_key=p_employee_key
 ), attendance as materialized (
  select s.business_date,s.shift_slot,min(s.started_at) first_start
  from jwpos_shared.shifts s join actors a on a.actor_id=s.actor_id
  where s.outlet_id=p_outlet and s.business_date between first_day and last_day and s.shift_slot in (1,2)
  group by s.business_date,s.shift_slot
 ), orders_with_trips as materialized (
  select o.id,case o.snapshot->>'deliveryMode' when 'roundtrip' then 2 else 1 end trip_count
  from jwpos_shared.orders o where o.outlet_id=p_outlet and o.business_date between first_day and last_day
  and o.snapshot->>'status' is not null and o.snapshot->>'status'<>'CANCELLED' and coalesce(o.snapshot->>'isDraft','false')<>'true'
  and o.snapshot->>'deliveryMode' in ('pickup','delivery','roundtrip')
 ), creator as materialized (
  select distinct on (e.order_id) e.order_id,s.actor_id
  from orders_with_trips o join jwpos_shared.shift_events e on e.order_id=o.id and e.kind='created'
  join jwpos_shared.shifts s on s.id=e.shift_id and s.outlet_id=p_outlet
  order by e.order_id,e.happened_at,e.shift_id
 ), trips as (
  select coalesce(sum(o.trip_count),0) n,count(o.id) notes
  from orders_with_trips o join creator c on c.order_id=o.id join actors a on a.actor_id=c.actor_id
 ), missed as (
  select coalesce(sum(o.trip_count),0) n from orders_with_trips o left join creator c on c.order_id=o.id where c.order_id is null
 ), days as (
  select count(distinct business_date) logged,count(*) filter(where shift_slot=1) morning,
    count(*) filter(where shift_slot=1 and (first_start at time zone 'Asia/Jakarta')::time>time '07:15:00') late
  from attendance
 )
 select jsonb_build_object('outletId',p_outlet,'employeeKey',p_employee_key,'month',to_char(p_month,'YYYY-MM'),
  'linked',exists(select 1 from actors),'recordedDays',days.logged,'morningDays',days.morning,
  'deliveryTrips',case when exists(select 1 from actors) and (days.logged>0 or trips.notes>0) then trips.n else null end,
  'lateCount',case when exists(select 1 from actors) and days.logged>0 then days.late else null end,
  'deliveryNotes',trips.notes,'unassignedTrips',missed.n,'checkedAt',now())
 into result from trips cross join missed cross join days;
 return result;
end $$;
revoke all on function jwpos_shared.owner_payroll_activity(uuid,text,date) from public,anon;
grant execute on function jwpos_shared.owner_payroll_activity(uuid,text,date) to authenticated;
create or replace function public.jwpos_owner_payroll_activity(p_outlet uuid,p_employee_key text,p_month date)
returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_payroll_activity(p_outlet,p_employee_key,p_month)$$;
revoke all on function public.jwpos_owner_payroll_activity(uuid,text,date) from public,anon;
grant execute on function public.jwpos_owner_payroll_activity(uuid,text,date) to authenticated;

-- Lazy audit detail for the same selected employee, period and outlet.
-- History is the actual POS shift-start record, not a synthetic authentication log.
create or replace function jwpos_shared.owner_payroll_activity_detail(p_outlet uuid,p_employee_key text,p_month date,p_kind text,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Jakarta')::date; first_day date; last_day date; result jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' or not exists(select 1 from public.jw2_outlets o where o.id=p_outlet and o.owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_employee_key is null or length(trim(p_employee_key)) not between 1 and 160 or p_month is null or extract(day from p_month)<>1 or p_month<date '1900-01-01' or p_month>today or p_kind is null or p_kind not in ('trips','attendance') or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 first_day:=greatest(p_month,date '2027-01-01');last_day:=least(today,(p_month+interval '1 month - 1 day')::date);
 if p_kind='trips' then
  with actors as materialized (select distinct actor_id from jwpos_shared.production_payroll_links where outlet_id=p_outlet and employee_key=p_employee_key),
  orders_with_trips as materialized (
   select o.id,o.business_date,o.snapshot->>'number' number,o.snapshot->>'deliveryMode' mode,case o.snapshot->>'deliveryMode' when 'roundtrip' then 2 else 1 end trip_count
   from jwpos_shared.orders o where o.outlet_id=p_outlet and o.business_date between first_day and last_day
   and o.snapshot->>'status' is not null and o.snapshot->>'status'<>'CANCELLED' and coalesce(o.snapshot->>'isDraft','false')<>'true'
   and o.snapshot->>'deliveryMode' in ('pickup','delivery','roundtrip')
  ), creator as materialized (
   select distinct on(e.order_id) e.order_id,s.actor_id,coalesce(nullif(s.actor_label,''),'Nama pegawai belum tercatat') employee,e.happened_at
   from orders_with_trips o join jwpos_shared.shift_events e on e.order_id=o.id and e.kind='created'
   join jwpos_shared.shifts s on s.id=e.shift_id and s.outlet_id=p_outlet
   order by e.order_id,e.happened_at,e.shift_id
  ), chosen as materialized (
   select o.*,c.employee,c.happened_at from orders_with_trips o join creator c on c.order_id=o.id join actors a on a.actor_id=c.actor_id
  ), page as (select * from chosen order by business_date desc,happened_at desc,id desc limit 25 offset p_offset)
  select jsonb_build_object('outletId',p_outlet,'employeeKey',p_employee_key,'month',to_char(p_month,'YYYY-MM'),'kind',p_kind,'offset',p_offset,
   'count',(select count(*) from chosen),'totalTrips',coalesce((select sum(trip_count) from chosen),0),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'day',business_date,'number',coalesce(number,'Nomor tidak tercatat'),'mode',mode,'trips',trip_count,'employee',employee) order by business_date desc,happened_at desc,id desc) from page),'[]'::jsonb)) into result;
 else
  with actors as materialized (select distinct actor_id from jwpos_shared.production_payroll_links where outlet_id=p_outlet and employee_key=p_employee_key),
  starts as materialized (
   select s.id,s.business_date,s.shift_slot,s.started_at,coalesce(nullif(s.actor_label,''),'Nama pegawai belum tercatat') employee,
    row_number() over(partition by s.business_date,s.shift_slot order by s.started_at,s.id) n
   from jwpos_shared.shifts s join actors a on a.actor_id=s.actor_id where s.outlet_id=p_outlet and s.business_date between first_day and last_day and s.shift_slot in (1,2)
  ), chosen as materialized (
   select *,case when shift_slot=2 then 'shift2' when n>1 then 'repeat' when (started_at at time zone 'Asia/Jakarta')::time>time '07:15:00' then 'late' else 'on_time' end state
   from starts
  ), page as (select * from chosen order by business_date desc,started_at desc,id desc limit 25 offset p_offset)
  select jsonb_build_object('outletId',p_outlet,'employeeKey',p_employee_key,'month',to_char(p_month,'YYYY-MM'),'kind',p_kind,'offset',p_offset,
   'count',(select count(*) from chosen),'lateCount',(select count(*) from chosen where state='late'),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'day',business_date,'slot',shift_slot,'startedAt',started_at,'employee',employee,'state',state) order by business_date desc,started_at desc,id desc) from page),'[]'::jsonb)) into result;
 end if;
 return result;
end $$;
revoke all on function jwpos_shared.owner_payroll_activity_detail(uuid,text,date,text,integer) from public,anon;
grant execute on function jwpos_shared.owner_payroll_activity_detail(uuid,text,date,text,integer) to authenticated;
create or replace function public.jwpos_owner_payroll_activity_detail(p_outlet uuid,p_employee_key text,p_month date,p_kind text,p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.owner_payroll_activity_detail(p_outlet,p_employee_key,p_month,p_kind,p_offset)$$;
revoke all on function public.jwpos_owner_payroll_activity_detail(uuid,text,date,text,integer) from public,anon;
grant execute on function public.jwpos_owner_payroll_activity_detail(uuid,text,date,text,integer) to authenticated;
