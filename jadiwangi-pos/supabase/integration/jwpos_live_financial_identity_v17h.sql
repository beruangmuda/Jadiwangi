-- Live financial identity, compatible with existing POS snapshot commands.
-- Existing receipts, archives, manual expenses and petty-wallet records remain canonical.
-- One confirmed tender per current order. No payment for unpaid orders or drafts.
alter table jwpos_shared.orders add constraint jwpos_orders_outlet_order_unique unique(outlet_id,id);
create table jwpos_shared.live_order_payments (
 payment_id uuid primary key default gen_random_uuid(),
 order_id uuid not null unique,
 outlet_id uuid not null,
 owner_id uuid not null,
 method text not null check(method in ('cash','qris','owner_internal')),
 payment_source text not null check(payment_source in ('cash','qris_static','qris_legacy','owner_internal')),
 order_amount bigint not null check(order_amount>=0),
 amount bigint not null check(amount>=0),
 cash_received bigint,
 cash_change bigint,
 confirmed_at timestamptz not null,
 payment_date date not null check(payment_date=(confirmed_at at time zone 'Asia/Jakarta')::date),
 actor uuid references auth.users(id),
 qris_request_id uuid unique references jwpos_shared.static_qris_payments(request_id) on delete set null,
 recorded_at timestamptz not null default now(),
 foreign key(outlet_id,order_id) references jwpos_shared.orders(outlet_id,id) on delete cascade,
 foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id),
 check((method='owner_internal' and amount=0 and payment_source='owner_internal') or (method<>'owner_internal' and amount=order_amount)),
 check((method='cash' and payment_source='cash') or (method='qris' and payment_source in ('qris_static','qris_legacy')) or method='owner_internal'),
 check((method='cash' and ((cash_received is null and cash_change is null) or (cash_received is not null and cash_change is not null and cash_received>=amount and cash_change=cash_received-amount))) or (method<>'cash' and cash_received is null and cash_change is null)),
 check(qris_request_id is null or payment_source='qris_static')
);
create index jwpos_live_payments_outlet_date_idx on jwpos_shared.live_order_payments(outlet_id,payment_date,method);
alter table jwpos_shared.live_order_payments enable row level security;
revoke all on jwpos_shared.live_order_payments from public,anon,authenticated;

create function jwpos_shared.capture_order_payment_v17h(p_order jwpos_shared.orders,p_actor uuid)
returns void language plpgsql security definer set search_path='' as $$
declare own uuid; m text; src text; order_value bigint; money bigint; ts timestamptz; tender bigint; change_value bigint; q jwpos_shared.static_qris_payments%rowtype; actor_id uuid:=p_actor; req uuid; persisted jwpos_shared.live_order_payments%rowtype;
begin
 if p_order.snapshot->>'payment' is distinct from 'PAID' then return; end if;
 m:=p_order.snapshot->>'method'; order_value:=(p_order.snapshot->>'total')::bigint; ts:=(p_order.snapshot->>'paidAt')::timestamptz;
 if m is null or m not in ('cash','qris','owner_internal') or order_value is null or order_value<0 or ts is null then raise exception 'PAYMENT_FACTS_INVALID';end if;
 select owner_id into strict own from public.jw2_outlets where id=p_order.outlet_id;
 money:=case when m='owner_internal' then 0 else order_value end;
 if m='cash' then
  src:='cash';tender:=(p_order.snapshot->>'cashReceived')::bigint;
  if tender is not null then if tender<money then raise exception 'PAYMENT_CASH_TOO_LOW';end if;change_value:=tender-money;end if;
 elsif m='owner_internal' then src:='owner_internal';
 else
  select * into q from jwpos_shared.static_qris_payments where order_id=p_order.id and outlet_id=p_order.outlet_id;
  if found then
   if q.amount<>money or q.confirmed_at<>ts then raise exception 'PAYMENT_QRIS_FACT_MISMATCH';end if;
   src:='qris_static';req:=q.request_id;actor_id:=q.actor;
  else
   if p_order.snapshot->>'paymentSource'='qris_static' then raise exception 'PAYMENT_QRIS_EVIDENCE_LINK_MISSING';end if;
   src:='qris_legacy';
  end if;
 end if;
 insert into jwpos_shared.live_order_payments(order_id,outlet_id,owner_id,method,payment_source,order_amount,amount,cash_received,cash_change,confirmed_at,payment_date,actor,qris_request_id)
 values(p_order.id,p_order.outlet_id,own,m,src,order_value,money,tender,change_value,ts,(ts at time zone 'Asia/Jakarta')::date,actor_id,req)
 on conflict(order_id) do nothing;
 select * into strict persisted from jwpos_shared.live_order_payments where order_id=p_order.id;
 if row(persisted.outlet_id,persisted.owner_id,persisted.method,persisted.payment_source,persisted.order_amount,persisted.amount,persisted.cash_received,persisted.cash_change,persisted.confirmed_at,persisted.qris_request_id)
 is distinct from row(p_order.outlet_id,own,m,src,order_value,money,tender,change_value,ts,req) then raise exception 'PAYMENT_ALREADY_CAPTURED_DIFFERENT_FACTS';end if;
end $$;
revoke all on function jwpos_shared.capture_order_payment_v17h(jwpos_shared.orders,uuid) from public,anon,authenticated;
create function jwpos_shared.capture_order_payment_trigger_v17h()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' and old.snapshot->>'payment'='PAID' and new.snapshot->>'payment' is distinct from 'PAID' then raise exception 'PAYMENT_REVERSAL_REQUIRES_EXPLICIT_REFUND';end if;
 perform jwpos_shared.capture_order_payment_v17h(new,auth.uid());
 return new;
end $$;
revoke all on function jwpos_shared.capture_order_payment_trigger_v17h() from public,anon,authenticated;
create trigger jwpos_capture_order_payment_v17h after insert or update of snapshot on jwpos_shared.orders for each row execute function jwpos_shared.capture_order_payment_trigger_v17h();
do $$declare r jwpos_shared.orders%rowtype;begin
 for r in select * from jwpos_shared.orders where snapshot->>'payment'='PAID' loop perform jwpos_shared.capture_order_payment_v17h(r,null);end loop;
end$$;

-- Read-only, namespaced transaction IDs; no replicated business expense writes.
-- These are distinct cash/account events, NOT an additive profit total.
-- Petty funding (owner record and POS wallet movement) and kasbon are distinct from operating expense.
create view jwpos_shared.live_financial_transaction_index with (security_invoker=true) as
 select 'payment:'||p.payment_id::text as transaction_id,p.payment_id as source_id,p.owner_id,p.outlet_id,p.order_id,
 p.payment_date as business_date,p.confirmed_at as recorded_at,
 case when p.method='owner_internal' then 'owner_internal' else 'sale_receipt' end as event_type,
 p.method,p.amount,p.order_amount as reference_amount,'pos_payment'::text as source_type,'sale'::text as category
 from jwpos_shared.live_order_payments p
 union all
 select 'owner_ledger:'||e.id::text,e.id,e.owner_id,e.outlet_id,null::uuid,e.business_date,e.created_at,
 case when e.kind='income' then 'legacy_manual_income' when lower(trim(e.category))='petty cash' then 'owner_petty_funding_record' when lower(trim(e.category))='kasbon' then 'employee_advance' else 'owner_operating_expense' end,
 e.method,e.amount,e.amount,'owner_ledger',e.category
 from public.jw2_ledger e
 union all
 select 'petty_spend:'||e.id::text,e.id,o.owner_id,e.outlet_id,null::uuid,(e.at at time zone 'Asia/Jakarta')::date,e.at,'petty_wallet_expense','cash',e.amount,e.amount,'petty_spend','Petty Cash'
 from jwpos_shared.expenses e join public.jw2_outlets o on o.id=e.outlet_id
 union all
 select 'petty_fund:'||f.id::text,f.id,o.owner_id,f.outlet_id,null::uuid,(f.at at time zone 'Asia/Jakarta')::date,f.at,'petty_wallet_transfer','cash',f.amount,f.amount,'petty_fund','Petty Cash'
 from jwpos_shared.funds f join public.jw2_outlets o on o.id=f.outlet_id;
revoke all on jwpos_shared.live_financial_transaction_index from public,anon,authenticated;
comment on view jwpos_shared.live_financial_transaction_index is 'Read-only identity index for current financial records. Do not sum unlike event types or import legacy receipts here. Owner petty funding/pos fund transfers/employee advance are not additive operating expense.';
comment on table jwpos_shared.live_order_payments is 'Distinct server-generated Payment ID for each confirmed full tender. Actual cash/QRIS receipt, owner_internal records zero money. Refunds or partial/multi tender require a separate explicit workflow.';
