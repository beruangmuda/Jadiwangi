begin;
-- Imported legacy monthly customer aggregates, not POS order records,
-- confirmed bank payments, or additional revenue. Keep source coverage
-- separate so an empty report differs from a missing month.
create table jwpos_shared.historical_customer_months(
 outlet_id uuid not null references public.jw2_outlets(id),
 month date not null check(month>=date '1900-01-01' and extract(day from month)=1),
 source_file text not null check(length(source_file) between 1 and 300),
 source_sha256 text not null check(source_sha256~'^[0-9a-f]{64}$'),
 row_count integer not null check(row_count>=0),
 transaction_count bigint not null check(transaction_count>=0),
 nominal_total bigint not null check(nominal_total>=0),
 imported_at timestamptz not null default now(),
 primary key(outlet_id,month)
);
create table jwpos_shared.historical_customer_monthly(
 outlet_id uuid not null,
 month date not null,
 source_rank integer not null check(source_rank>0),
 customer_name text not null check(length(btrim(customer_name)) between 1 and 200),
 name_key text generated always as(lower(btrim(regexp_replace(customer_name,'^(Pulomas[[:space:]_:-]*)+','','i')))) stored,
 total_transactions bigint not null check(total_transactions>=0),
 total_nominal bigint not null check(total_nominal>=0),
 primary key(outlet_id,month,source_rank),
 foreign key(outlet_id,month) references jwpos_shared.historical_customer_months(outlet_id,month) on delete cascade
);
create index historical_customer_name_idx on jwpos_shared.historical_customer_monthly(outlet_id,name_key,month);
alter table jwpos_shared.historical_customer_months enable row level security;
alter table jwpos_shared.historical_customer_monthly enable row level security;
revoke all on jwpos_shared.historical_customer_months,jwpos_shared.historical_customer_monthly from public,anon,authenticated;
-- Owner-only name-based analytics. Source exports do not contain reliable
-- customer IDs, phone numbers, receipt IDs, payment method, or paid status.
-- Do not use name grouping to grant loyal-customer benefits automatically.
create function jwpos_shared.historical_customer_summary(p_outlet uuid,p_start date,p_end date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_start is null or p_end is null or p_start>p_end or p_start<date '1900-01-01' or extract(day from p_start)<>1 or extract(day from p_end)<>1 or p_end>date_trunc('month',now() at time zone 'Asia/Jakarta')::date then raise exception 'INVALID_PERIOD';end if;
 with m as (
  select m.*,h.turnover as recorded_turnover
  from jwpos_shared.historical_customer_months m
  left join public.jw2_monthly_summary h on h.outlet_id=m.outlet_id and h.period=to_char(m.month,'YYYY-MM')
  where m.outlet_id=p_outlet and m.month between p_start and p_end
 ), detail as (
  select r.* from jwpos_shared.historical_customer_monthly r where r.outlet_id=p_outlet and r.month between p_start and p_end
 ), grouped as (
  select name_key,(array_agg(customer_name order by month desc,source_rank))[1] as name,
   sum(total_transactions) as transactions,sum(total_nominal) as nominal,count(distinct month) as active_months,
   count(*)>count(distinct month) as has_shared_name
  from detail group by name_key
 ), ranked as (
  select * from grouped order by nominal desc,transactions desc,name_key limit 10
 )
 select jsonb_build_object(
  'outletId',p_outlet,'start',to_char(p_start,'YYYY-MM'),'end',to_char(p_end,'YYYY-MM'),
  'source','legacy_monthly_customer_aggregate','identityBasis','reported_name',
  'reportedMonths',(select count(*) from m),
  'rowCount',coalesce((select sum(row_count) from m),0),
  'transactionCount',coalesce((select sum(transaction_count) from m),0),
  'nominalTotal',coalesce((select sum(nominal_total) from m),0),
  'distinctReportedNames',(select count(*) from grouped),
  'repeatReportedNames',(select count(*) from grouped where active_months>=2),
  'months',coalesce((select jsonb_agg(jsonb_build_object('month',to_char(month,'YYYY-MM'),'rows',row_count,'transactions',transaction_count,'nominal',nominal_total,'recordedTurnover',recorded_turnover,'difference',case when recorded_turnover is not null then nominal_total-recorded_turnover else null end) order by month) from m),'[]'::jsonb),
  'topNames',coalesce((select jsonb_agg(jsonb_build_object('name',name,'transactions',transactions,'nominal',nominal,'activeMonths',active_months,'ambiguousSameMonth',has_shared_name) order by nominal desc,transactions desc,name_key) from ranked),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function jwpos_shared.historical_customer_summary(uuid,date,date) from public,anon;
grant execute on function jwpos_shared.historical_customer_summary(uuid,date,date) to authenticated;
create function public.jwpos_owner_historical_customer_summary(p_outlet uuid,p_start date,p_end date) returns jsonb
language sql stable security invoker set search_path='' as $$select jwpos_shared.historical_customer_summary(p_outlet,p_start,p_end)$$;
revoke all on function public.jwpos_owner_historical_customer_summary(uuid,date,date) from public,anon;
grant execute on function public.jwpos_owner_historical_customer_summary(uuid,date,date) to authenticated;
commit;
