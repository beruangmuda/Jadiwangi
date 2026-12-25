begin;
-- Owner-only reporting aggregates; no duplicate ledger inserts, no full customer phone in results.
create function jwpos_shared.owner_report(p_outlet uuid,p_year integer,p_month date,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare day_now date:=(now() at time zone 'Asia/Jakarta')::date; m_start date; m_end date; prev_start date; prev_end date; y_start date; y_end date; first_order date; first_petty date; has_prior_orders boolean; has_prior_paid boolean; annual jsonb; finance jsonb; products jsonb; customers jsonb; transactions jsonb; transaction_count bigint;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_year<1900 or p_year>extract(year from day_now)::int or p_month is null or extract(year from p_month)::int<>p_year or p_month>day_now or p_offset<0 or p_offset>1000000 then raise exception 'INVALID_PERIOD';end if;
 m_start:=date_trunc('month',p_month)::date;
 m_end:=least((m_start+interval '1 month')::date,day_now+1);
 prev_start:=(m_start-interval '1 year')::date;
 prev_end:=case when m_start=date_trunc('month',day_now)::date then least((prev_start+interval '1 month')::date,prev_start+(m_end-m_start)) else (prev_start+interval '1 month')::date end;
 y_start:=make_date(p_year,1,1);y_end:=make_date(p_year+1,1,1);
 select min(business_date) into first_order from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED';
 select min(d) into first_petty from (select (at at time zone 'Asia/Jakarta')::date d from jwpos_shared.funds where outlet_id=p_outlet union all select (at at time zone 'Asia/Jakarta')::date from jwpos_shared.expenses where outlet_id=p_outlet) p;
 select exists(select 1 from jwpos_shared.orders where outlet_id=p_outlet and business_date>=prev_start and business_date<prev_end and snapshot->>'status'<>'CANCELLED') into has_prior_orders;
 select exists(select 1 from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED' and snapshot->>'payment'='PAID' and ((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date>=prev_start and ((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date<prev_end) into has_prior_paid;

 with months as (select g::date start_date,(g+interval '1 month')::date end_date from generate_series(y_start::timestamp,(y_end-interval '1 month')::timestamp,interval '1 month') g where g::date<=day_now),
 o as (select business_date,snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED'),
 booked as (select date_trunc('month',business_date)::date period,count(*) orders,sum((s->>'total')::bigint) turnover,coalesce(sum((s->>'total')::bigint) filter(where s->>'payment'<>'PAID'),0) outstanding from o where business_date>=y_start and business_date<y_end group by 1),
 paid as (select date_trunc('month',paid_day)::date period,count(*) payments,sum((s->>'total')::bigint) received,coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='cash'),0) cash,coalesce(sum((s->>'total')::bigint) filter(where s->>'method'='qris'),0) qris from o where s->>'payment'='PAID' and paid_day>=y_start and paid_day<y_end group by 1),
 petty as (select date_trunc('month',at at time zone 'Asia/Jakarta')::date period,count(*) n,sum(amount) spent from jwpos_shared.expenses where outlet_id=p_outlet and (at at time zone 'Asia/Jakarta')::date>=y_start and (at at time zone 'Asia/Jakarta')::date<y_end group by 1)
 select coalesce(jsonb_agg(jsonb_build_object('month',to_char(m.start_date,'YYYY-MM'),'orders',coalesce(b.orders,0),'turnover',coalesce(b.turnover,0),'outstanding',coalesce(b.outstanding,0),'payments',coalesce(p.payments,0),'received',coalesce(p.received,0),'cash',coalesce(p.cash,0),'qris',coalesce(p.qris,0),'pettySpent',coalesce(e.spent,0),'pettyCount',coalesce(e.n,0)) order by m.start_date),'[]'::jsonb)
 into annual from months m left join booked b on b.period=m.start_date left join paid p on p.period=m.start_date left join petty e on e.period=m.start_date;
 select value into finance from jsonb_array_elements(annual) where value->>'month'=to_char(m_start,'YYYY-MM');

 -- Product frequency counts distinct orders containing a service (combine regular/Express variants); quantity remains unit-specific.
 with lines as (
 select o.id,o.business_date,regexp_replace(i->>'serviceId','-(reg|exp)$','')||':'||(i->>'unit') k,
 regexp_replace(i->>'name',' · (Express 6 Jam|Regular)$','') label,i->>'unit' unit,(i->>'actual')::numeric qty,(i->>'subtotal')::bigint amount
 from jwpos_shared.orders o cross join lateral jsonb_array_elements(o.snapshot->'items') i
 where o.outlet_id=p_outlet and o.snapshot->>'status'<>'CANCELLED' and ((o.business_date>=m_start and o.business_date<m_end) or (o.business_date>=prev_start and o.business_date<prev_end))
 ), grouped as (
 select k,max(label) label,max(unit) unit,count(distinct id) filter(where business_date>=m_start and business_date<m_end) current_orders,count(distinct id) filter(where business_date>=prev_start and business_date<prev_end) prior_orders,
 coalesce(sum(qty) filter(where business_date>=m_start and business_date<m_end),0) current_qty,coalesce(sum(amount) filter(where business_date>=m_start and business_date<m_end),0) current_amount
 from lines group by k), ranked as (select * from grouped where current_orders>0 order by current_orders desc,current_amount desc,k limit 10)
 select coalesce(jsonb_agg(jsonb_build_object('key',k,'label',label,'unit',unit,'orders',current_orders,'priorOrders',case when has_prior_orders then prior_orders else null end,'quantity',current_qty,'amount',current_amount) order by current_orders desc,current_amount desc,k),'[]'::jsonb) into products from ranked;

 -- Top spender = actual settled payments by payment date, grouped by normalized phone, not unpaid orders.
 with pay as (select snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'payment'='PAID' and snapshot->>'status'<>'CANCELLED'),
 g as (select s->>'phone' phone,(array_agg(s->>'customer' order by (s->>'paidAt')::timestamptz desc) filter(where paid_day>=m_start and paid_day<m_end))[1] name,
 coalesce(sum((s->>'total')::bigint) filter(where paid_day>=m_start and paid_day<m_end),0) current_spend,coalesce(sum((s->>'total')::bigint) filter(where paid_day>=prev_start and paid_day<prev_end),0) prior_spend,
 count(*) filter(where paid_day>=m_start and paid_day<m_end) orders
 from pay where (paid_day>=m_start and paid_day<m_end) or (paid_day>=prev_start and paid_day<prev_end) group by s->>'phone'),
 ranked as (select * from g where current_spend>0 order by current_spend desc,orders desc,phone limit 10)
 select coalesce(jsonb_agg(jsonb_build_object('key',md5(phone),'name',name,'lastFour',right(phone,4),'spend',current_spend,'priorSpend',case when has_prior_paid then prior_spend else null end,'orders',orders) order by current_spend desc,orders desc,phone),'[]'::jsonb) into customers from ranked;

 -- All order/payment records in the selected month (including cancelled records, with status); fixed 25-row page.
 with t as (select id,business_date,snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet),
 chosen as (select * from t where (business_date>=m_start and business_date<m_end) or (paid_day>=m_start and paid_day<m_end))
 select count(*) into transaction_count from chosen;
 with t as (select id,business_date,snapshot s,((snapshot->>'paidAt')::timestamptz at time zone 'Asia/Jakarta')::date paid_day from jwpos_shared.orders where outlet_id=p_outlet),
 chosen as (select * from t where (business_date>=m_start and business_date<m_end) or (paid_day>=m_start and paid_day<m_end) order by greatest(business_date,coalesce(paid_day,business_date)) desc,(s->>'createdAt')::timestamptz desc,id desc limit 25 offset p_offset)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',s->>'number','customer',s->>'customer','createdAt',s->>'createdAt','paidAt',s->>'paidAt','status',s->>'status','payment',s->>'payment','total',(s->>'total')::bigint,'method',s->>'method','items',(select coalesce(jsonb_agg(jsonb_build_object('label',i->>'name','actual',i->'actual','billable',i->'billable','unit',i->>'unit','amount',i->'subtotal')),'[]'::jsonb) from jsonb_array_elements(s->'items') i)) order by greatest(business_date,coalesce(paid_day,business_date)) desc,(s->>'createdAt')::timestamptz desc,id desc),'[]'::jsonb) into transactions from chosen;
 return jsonb_build_object('outletId',p_outlet,'year',p_year,'month',to_char(m_start,'YYYY-MM'),'monthEnd',m_end-1,'priorStart',prev_start,'priorEnd',prev_end-1,'checkedAt',now(),'firstOrderDate',first_order,'firstPettyDate',first_petty,'monthly',annual,'financial',finance,'products',products,'customers',customers,'hasPriorOrders',has_prior_orders,'hasPriorPaid',has_prior_paid,'transactions',transactions,'transactionCount',transaction_count,'offset',p_offset);
end $$;
revoke all on function jwpos_shared.owner_report(uuid,integer,date,integer) from public,anon;grant execute on function jwpos_shared.owner_report(uuid,integer,date,integer) to authenticated;
create function public.jwpos_owner_report(p_outlet uuid,p_year integer,p_month date,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$
 select jwpos_shared.owner_report(p_outlet,p_year,p_month,p_offset)
$$;
revoke all on function public.jwpos_owner_report(uuid,integer,date,integer) from public,anon;grant execute on function public.jwpos_owner_report(uuid,integer,date,integer) to authenticated;
-- Changes outside POS (manual expense, payroll or historical summary edits) also invalidate Owner's report.
create trigger jw2_ledger_owner_pulse after insert or update or delete on public.jw2_ledger for each row execute function jwpos_shared.pulse_owner();
create trigger jw2_payroll_owner_pulse after insert or update or delete on public.jw2_payroll for each row execute function jwpos_shared.pulse_owner();
create trigger jw2_months_owner_pulse after insert or update or delete on public.jw2_months for each row execute function jwpos_shared.pulse_owner();
create trigger jw2_monthly_summary_owner_pulse after insert or update or delete on public.jw2_monthly_summary for each row execute function jwpos_shared.pulse_owner();
commit;
