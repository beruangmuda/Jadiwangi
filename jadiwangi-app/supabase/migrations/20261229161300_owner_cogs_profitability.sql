-- v30 review candidate: monthly management COGS, kg and pcs only.
-- Carpet/curtain work is subcontracted per Owner; meter revenue and identified
-- subcontract costs are excluded. No data updates except explicit policy/review.
create table if not exists jwpos_shared.cogs_policy (
 outlet_id uuid primary key references public.jw2_outlets(id),owner_id uuid not null,
 target_margin numeric(5,2) not null check(target_margin between 0 and 100)
);
create table if not exists jwpos_shared.cogs_expense_review (
 outlet_id uuid not null references public.jw2_outlets(id),owner_id uuid not null,
 month date not null check(extract(day from month)=1),fingerprint text not null,
 reviewed_at timestamptz not null default now(),primary key(outlet_id,month)
);
alter table jwpos_shared.cogs_policy enable row level security;
alter table jwpos_shared.cogs_expense_review enable row level security;
revoke all on jwpos_shared.cogs_policy,jwpos_shared.cogs_expense_review from public,anon,authenticated;

-- Actual recorded categories are shared with Laporan Pengeluaran.
-- Explicitly described carpet/curtain subcontract costs are excluded, not guessed.
create or replace function jwpos_shared.cogs_cost_category(p_category text,p_note text)
returns text language plpgsql immutable set search_path='' as $$
declare label text:=public.jw2_expense_category(p_category,p_note);
 text_value text:=lower(coalesce(p_category,'')||' '||coalesce(p_note,''));
 raw text:=lower(trim(coalesce(p_category,'')));
begin
 if raw in ('karpet','gorden','karpet & gorden','karpet/gorden','karpet dan gorden') then return 'Subkon Karpet/Gorden';end if;
 if text_value ~ '\y(karpet|gorden|vitrase)\y' and text_value ~ '\y(subkon|subkontrak|subcontract|subcontractor|maklon|outsourcing|outsource)\y' then
  if label in ('Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN') then return 'Perlu pilih kategori';end if;
  return 'Subkon Karpet/Gorden';
 end if;
 if raw in ('listrik & air','listrik dan air') and label='Perlu pilih kategori' then return 'Listrik & air (gabungan)';end if;
 if label in ('Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN') and text_value ~ '\y(karpet|gorden|vitrase)\y' then
  -- A mixed or unclear purchase cannot be assigned to in-house production by guessing.
  return 'Perlu pilih kategori';
 end if;
 return label;
end $$;
revoke all on function jwpos_shared.cogs_cost_category(text,text) from public,anon,authenticated;

create or replace function jwpos_shared.cogs_expense_fingerprint(p_owner uuid,p_outlet uuid,p_month date,p_end date)
returns text language sql stable set search_path='' as $$
 select md5(coalesce(jsonb_agg(jsonb_build_array(id,business_date,category,note,amount) order by id),'[]'::jsonb)::text)
 from public.jw2_ledger where owner_id=p_owner and outlet_id=p_outlet and kind='expense' and business_date between p_month and p_end
$$;
revoke all on function jwpos_shared.cogs_expense_fingerprint(uuid,uuid,date,date) from public,anon,authenticated;

create or replace function jwpos_shared.owner_cogs_month(p_outlet uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Jakarta')::date; last_day date; fp text; result jsonb;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_month is null or p_month<date '1900-01-01' or extract(day from p_month)<>1 or p_month>today then raise exception 'INVALID_MONTH';end if;
 last_day:=least(today,(p_month+interval '1 month - 1 day')::date);
 fp:=jwpos_shared.cogs_expense_fingerprint(who,p_outlet,p_month,last_day);
 with costs as materialized (
  select jwpos_shared.cogs_cost_category(category,note) cat,business_date,amount
  from public.jw2_ledger where owner_id=who and outlet_id=p_outlet and kind='expense' and business_date between p_month and last_day
 ), cost_groups as (
  select cat, sum(amount) amount,count(*) n,array_agg(distinct extract(day from business_date)::int order by extract(day from business_date)::int) days from costs group by cat
 ), selected as materialized (
  select id,snapshot s,jwpos_shared.is_internal(snapshot) internal
  from jwpos_shared.orders where outlet_id=p_outlet and business_date between p_month and last_day and snapshot->>'status'<>'CANCELLED' and coalesce(snapshot->>'isDraft','false')<>'true'
 ), items as materialized (
  select o.id,o.internal,i->>'unit' unit,
   case when jsonb_typeof(i->'actual')='number' and (i->>'actual')::numeric>0 then (i->>'actual')::numeric end qty,
   case when jsonb_typeof(i->'subtotal')='number' and (i->>'subtotal')::numeric>=0 and trunc((i->>'subtotal')::numeric)=(i->>'subtotal')::numeric then (i->>'subtotal')::numeric end amount
  from selected o cross join lateral jsonb_array_elements(case when jsonb_typeof(o.s->'items')='array' then o.s->'items' else '[]'::jsonb end) i
 ), order_check as (
  select o.id,case when count(i.id)=0 or bool_or(i.qty is null or i.amount is null or i.unit is null or i.unit not in ('kg','pcs','m')) then true
   when jsonb_typeof(o.s->'total') is distinct from 'number' then true
   when o.s ? 'shippingFee' and jsonb_typeof(o.s->'shippingFee') is distinct from 'number' then true
   else sum(i.amount)+coalesce((o.s->>'shippingFee')::numeric,0) <> (o.s->>'total')::numeric end invalid
  from selected o left join items i on i.id=o.id group by o.id,o.s
 ), sales as (
  select unit,coalesce(sum(qty) filter(where not internal),0) qty,coalesce(sum(amount) filter(where not internal),0) amount,
   coalesce(sum(qty) filter(where internal),0) internal_qty from items where unit in ('kg','pcs','m') group by unit
 )
 select jsonb_build_object('outletId',p_outlet,'month',to_char(p_month,'YYYY-MM'),'start',p_month,'end',last_day,'checkedAt',now(),
 'target',coalesce((select target_margin from jwpos_shared.cogs_policy where outlet_id=p_outlet and owner_id=who),50),
 'fingerprint',fp,'expenseReviewed',exists(select 1 from jwpos_shared.cogs_expense_review where outlet_id=p_outlet and owner_id=who and month=p_month and fingerprint=fp),
 'expenseCount',(select count(*) from costs),
 'costs',coalesce((select jsonb_agg(jsonb_build_object('category',cat,'amount',amount,'count',n,'days',days) order by cat) from cost_groups),'[]'::jsonb),
 'payrollComplete',coalesce((select payroll_complete from public.jw2_months where owner_id=who and outlet_id=p_outlet and period=to_char(p_month,'YYYY-MM')),false),
 'payroll',coalesce((select jsonb_agg(detail||jsonb_build_object('id',id) order by employee_key) from public.jw2_payroll where owner_id=who and outlet_id=p_outlet and period=to_char(p_month,'YYYY-MM')),'[]'::jsonb),
 'archivePayroll',(select count(*) from public.jw2_archives a where a.owner_id=who and a.outlet_id=p_outlet and a.period=to_char(p_month,'YYYY-MM') and not exists(select 1 from public.jw2_payroll p where p.owner_id=who and p.outlet_id=p_outlet and p.period=a.period and p.employee_key=a.employee_key)),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('unit',unit,'quantity',qty,'revenue',amount,'internalQuantity',internal_qty) order by unit) from sales),'[]'::jsonb),
 'posOrders',(select count(*) from selected),'invalidOrders',(select count(*) from order_check where invalid),
 'archiveOrders',(select count(*) from jwpos_shared.historical_receipts where outlet_id=p_outlet and created_at>=(p_month::timestamp at time zone 'Asia/Jakarta') and created_at<((last_day+1)::timestamp at time zone 'Asia/Jakarta')),
 'legacyIncome',exists(select 1 from public.jw2_ledger where owner_id=who and outlet_id=p_outlet and kind='income' and business_date between p_month and last_day),
 'historicalSummary',exists(select 1 from public.jw2_monthly_summary where owner_id=who and outlet_id=p_outlet and period=to_char(p_month,'YYYY-MM')),
 'firstPosDay',(select min(business_date) from jwpos_shared.orders where outlet_id=p_outlet and snapshot->>'status'<>'CANCELLED')) into result;
 return result;
end $$;
create or replace function public.jwpos_owner_cogs_month(p_outlet uuid,p_month date)
returns jsonb language sql stable set search_path='' as $$select jwpos_shared.owner_cogs_month(p_outlet,p_month)$$;

create or replace function jwpos_shared.owner_cogs_review(p_outlet uuid,p_month date,p_fingerprint text)
returns boolean language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();today date:=(now() at time zone 'Asia/Jakarta')::date;fp text;
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_month is null or p_month<date '1900-01-01' or extract(day from p_month)<>1 or p_month>today then raise exception 'INVALID_MONTH';end if;
 fp:=jwpos_shared.cogs_expense_fingerprint(who,p_outlet,p_month,least(today,(p_month+interval '1 month - 1 day')::date));
 if p_fingerprint is distinct from fp then raise exception 'EXPENSE_CHANGED';end if;
 insert into jwpos_shared.cogs_expense_review(outlet_id,owner_id,month,fingerprint) values(p_outlet,who,p_month,fp)
 on conflict(outlet_id,month) do update set fingerprint=excluded.fingerprint,reviewed_at=now() where jwpos_shared.cogs_expense_review.owner_id=who;
 return found;
end $$;
create or replace function public.jwpos_owner_cogs_review(p_outlet uuid,p_month date,p_fingerprint text)
returns boolean language sql set search_path='' as $$select jwpos_shared.owner_cogs_review(p_outlet,p_month,p_fingerprint)$$;
create or replace function jwpos_shared.owner_cogs_target(p_outlet uuid,p_target numeric)
returns boolean language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
 if who is null or jwpos_shared.role_for(p_outlet) is distinct from 'owner' or not exists(select 1 from public.jw2_outlets where id=p_outlet and owner_id=who) then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if p_target is null or p_target<0 or p_target>100 or round(p_target,2)<>p_target then raise exception 'INVALID_TARGET';end if;
 insert into jwpos_shared.cogs_policy(outlet_id,owner_id,target_margin) values(p_outlet,who,p_target) on conflict(outlet_id) do update set target_margin=excluded.target_margin where jwpos_shared.cogs_policy.owner_id=who;
 return found;
end $$;
create or replace function public.jwpos_owner_cogs_target(p_outlet uuid,p_target numeric)
returns boolean language sql set search_path='' as $$select jwpos_shared.owner_cogs_target(p_outlet,p_target)$$;
revoke all on function jwpos_shared.owner_cogs_month(uuid,date),public.jwpos_owner_cogs_month(uuid,date),jwpos_shared.owner_cogs_review(uuid,date,text),public.jwpos_owner_cogs_review(uuid,date,text),jwpos_shared.owner_cogs_target(uuid,numeric),public.jwpos_owner_cogs_target(uuid,numeric) from public,anon;
grant execute on function jwpos_shared.owner_cogs_month(uuid,date),public.jwpos_owner_cogs_month(uuid,date),jwpos_shared.owner_cogs_review(uuid,date,text),public.jwpos_owner_cogs_review(uuid,date,text),jwpos_shared.owner_cogs_target(uuid,numeric),public.jwpos_owner_cogs_target(uuid,numeric) to authenticated;
