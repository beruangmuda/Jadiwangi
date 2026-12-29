-- v28 staged: explicit shift slot, current employee identity, lazy Owner reports.
-- Null slots on older records are intentionally not inferred from clock times.
alter table jwpos_shared.shifts add column if not exists shift_slot smallint check (shift_slot in (1,2));
alter table jwpos_shared.expenses add column if not exists shift_id uuid references jwpos_shared.shifts(id);
create index if not exists jwpos_expense_shift_idx on jwpos_shared.expenses(outlet_id,shift_id) where shift_id is not null;

create or replace function jwpos_shared.select_shift(p_outlet uuid,p_slot smallint,p_expected_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); d date:=(now() at time zone 'Asia/Jakarta')::date; rec jwpos_shared.shifts%rowtype;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 if p_expected_day is distinct from d then raise exception 'CLOSING_DAY_CHANGED';end if;
 if p_slot is not null and p_slot not in (1,2) then raise exception 'INVALID_SHIFT_SLOT';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_outlet::text,0));
 select * into rec from jwpos_shared.shifts where outlet_id=p_outlet and actor_id=who and business_date=d and closed_at is null;
 if not found then
  if p_slot is null then return null;end if;
  insert into jwpos_shared.shifts(outlet_id,actor_id,actor_label,business_date,started_at,shift_slot)
   values(p_outlet,who,jwpos_shared.worker_label(p_outlet,who),d,clock_timestamp(),p_slot) returning * into rec;
 elsif p_slot is not null then
  if rec.shift_slot is null then
   update jwpos_shared.shifts set shift_slot=p_slot where id=rec.id returning * into rec;
  elsif rec.shift_slot<>p_slot then raise exception 'CLOSE_CURRENT_SHIFT_FIRST';
  end if;
 end if;
 return jsonb_build_object('shiftId',rec.id,'day',rec.business_date,'startedAt',rec.started_at,'slot',rec.shift_slot);
end $$;
-- Keep old POS RPC compatible until both new APKs are installed.
create or replace function public.jwpos_shift_select(p_outlet uuid,p_slot smallint,p_expected_day date)
returns jsonb language sql set search_path='' as $$select jwpos_shared.select_shift(p_outlet,p_slot,p_expected_day)$$;
revoke all on function jwpos_shared.select_shift(uuid,smallint,date),public.jwpos_shift_select(uuid,smallint,date) from public,anon;
grant execute on function jwpos_shared.select_shift(uuid,smallint,date),public.jwpos_shift_select(uuid,smallint,date) to authenticated;

-- Link new expenses to the exact active shift. Existing expenses are not rewritten.
create or replace function jwpos_shared.capture_expense_shift()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 new.shift_id:=null;
 if auth.uid() is not null and new.actor=auth.uid() then
  select id into new.shift_id from jwpos_shared.shifts where outlet_id=new.outlet_id and actor_id=auth.uid()
   and business_date=(new.at at time zone 'Asia/Jakarta')::date and closed_at is null;
 end if;
 return new;
end $$;
revoke all on function jwpos_shared.capture_expense_shift() from public,anon,authenticated;
drop trigger if exists jwpos_capture_expense_shift on jwpos_shared.expenses;
create trigger jwpos_capture_expense_shift before insert on jwpos_shared.expenses for each row execute function jwpos_shared.capture_expense_shift();

-- All list rows are metadata only; report JSON and photo paths are fetched on tap.
create or replace function jwpos_shared.owner_closing_period(p_outlet uuid,p_start date,p_end date,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start<date '1900-01-01' or p_start>p_end or p_end>(now() at time zone 'Asia/Jakarta')::date or p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 with rows as materialized (
  select s.id::text as id,s.business_date as day,s.actor_label as staff,s.started_at as started,s.closed_at as closed,s.shift_slot as slot,
   case when s.closed_at is not null then (s.report->>'orderCount')::int else null end as orders,'shift'::text as kind
  from jwpos_shared.shifts s where s.outlet_id=p_outlet and s.business_date between p_start and p_end
  union all
  select 'daily:'||c.business_date,c.business_date,'Rekap outlet harian',null,c.closed_at,null,(c.totals->>'transactions')::int,'daily'
  from jwpos_shared.closings c where c.outlet_id=p_outlet and c.business_date between p_start and p_end
   and not exists(select 1 from jwpos_shared.shifts s where s.outlet_id=p_outlet and s.business_date=c.business_date)
 ), page as (select * from rows order by day desc,slot asc nulls last,started asc nulls last,id limit 25 offset p_offset)
 select jsonb_build_object('outletId',p_outlet,'start',p_start,'end',p_end,'offset',p_offset,
 'count',(select count(*) from rows),'closedCount',(select count(*) from rows where closed is not null),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'day',day,'staffLabel',staff,'startedAt',started,'closedAt',closed,'slot',slot,'orderCount',orders,'kind',kind) order by day desc,slot asc nulls last,started asc nulls last,id) from page),'[]'::jsonb)) into result;
 return result;
end $$;
create or replace function public.jwpos_owner_closing_period(p_outlet uuid,p_start date,p_end date,p_offset integer default 0)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_closing_period(p_outlet,p_start,p_end,p_offset)$$;
revoke all on function jwpos_shared.owner_closing_period(uuid,date,date,integer),public.jwpos_owner_closing_period(uuid,date,date,integer) from public,anon;
grant execute on function jwpos_shared.owner_closing_period(uuid,date,date,integer),public.jwpos_owner_closing_period(uuid,date,date,integer) to authenticated;

create or replace function jwpos_shared.owner_closing_detail(p_outlet uuid,p_day date,p_shift uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; rec jwpos_shared.shifts%rowtype; daily jsonb; expenses jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_day is null or p_day<date '1900-01-01' or p_day>(now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_DATE';end if;
 if p_shift is not null then
  select * into rec from jwpos_shared.shifts where id=p_shift and outlet_id=p_outlet and business_date=p_day;
  if not found then raise exception 'SHIFT_FORBIDDEN' using errcode='42501';end if;
  result:=jsonb_build_object('shiftId',rec.id,'outletId',rec.outlet_id,'day',rec.business_date,'staffLabel',rec.actor_label,'startedAt',rec.started_at,'closedAt',rec.closed_at,'slot',rec.shift_slot,'report',rec.report);
 else
  select jsonb_build_object('outletId',outlet_id,'day',business_date,'closedAt',closed_at,'revision',revision,'totals',totals) into daily
  from jwpos_shared.closings where outlet_id=p_outlet and business_date=p_day;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'outletId',e.outlet_id,'note',e.note,'amount',e.amount,
  'date',(e.at at time zone 'Asia/Jakarta')::date,'createdAt',e.at,'evidence',jsonb_build_object('storagePath',case when e.evidence_expires_at>now() then e.evidence_path else null end,'expiresAt',e.evidence_expires_at)) order by e.at desc,e.id),'[]'::jsonb)
 into expenses from jwpos_shared.expenses e where e.outlet_id=p_outlet and
  ((p_shift is not null and e.shift_id=p_shift and e.at<=rec.closed_at) or
   (p_shift is null and e.at >= (p_day::timestamp at time zone 'Asia/Jakarta') and e.at < ((p_day+1)::timestamp at time zone 'Asia/Jakarta')));
 return jsonb_build_object('outletId',p_outlet,'day',p_day,'shift',result,'daily',daily,'expenses',expenses);
end $$;
create or replace function public.jwpos_owner_closing_detail(p_outlet uuid,p_day date,p_shift uuid default null)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_closing_detail(p_outlet,p_day,p_shift)$$;
revoke all on function jwpos_shared.owner_closing_detail(uuid,date,uuid),public.jwpos_owner_closing_detail(uuid,date,uuid) from public,anon;
grant execute on function jwpos_shared.owner_closing_detail(uuid,date,uuid),public.jwpos_owner_closing_detail(uuid,date,uuid) to authenticated;
