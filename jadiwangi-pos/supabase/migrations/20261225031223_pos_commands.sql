-- Staging command service; service_role only. Edge authenticates JWT and passes actor; SQL rechecks membership.
begin;
create function jwpos_private.enqueue_wa(p_order uuid,p_event text) returns void language plpgsql set search_path='' as $$
declare o public.jwpos_orders%rowtype; c public.jwpos_customers%rowtype; consent text; tmpl uuid;
begin select * into strict o from public.jwpos_orders where id=p_order;select * into strict c from public.jwpos_customers where id=o.customer_id;
select status into consent from public.jwpos_wa_consents where customer_id=c.id and normalized_phone=c.normalized_phone order by recorded_at desc,id desc limit 1;
select id into tmpl from public.jwpos_wa_templates where owner_id=o.owner_id and event_type=p_event and active and approval_status='APPROVED' order by version desc limit 1;
insert into public.jwpos_wa_outbox(owner_id,outlet_id,order_id,event_type,event_key,recipient_phone,status,template_id) values(o.owner_id,o.outlet_id,o.id,p_event,o.id::text||':'||p_event,c.normalized_phone,case when c.normalized_phone is not null and consent='granted' and tmpl is not null then 'queued' else 'skipped' end,tmpl) on conflict(event_key) do nothing;
end $$;
revoke all on function jwpos_private.enqueue_wa(uuid,text) from public,anon,authenticated;grant execute on function jwpos_private.enqueue_wa(uuid,text) to service_role;
create function public.jwpos_command(p_actor uuid,p_owner uuid,p_outlet uuid,p_request uuid,p_action text,p_data jsonb) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb; previous_action text; o public.jwpos_orders%rowtype; item jsonb; p public.jwpos_prices%rowtype; svc public.jwpos_services%rowtype; customer public.jwpos_customers%rowtype; sh public.jwpos_shifts%rowtype; fund public.jwpos_petty_funds%rowtype; e public.jwpos_petty_expenses%rowtype; pay public.jwpos_payments%rowtype; total bigint:=0; qty numeric; bill numeric; line bigint; items jsonb:='[]'::jsonb; mins integer:=0; ctr integer; code text; day date:=(now() at time zone 'Asia/Jakarta')::date; is_owner boolean; memberrole text; phone text; consent boolean; new_id uuid; amount bigint; cash bigint; expected bigint; balance bigint; n integer; target text; actorrole text;
begin
if p_actor is null or p_owner is null or p_outlet is null or p_request is null or not jwpos_private.can_outlet(p_owner,p_outlet,p_actor) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
is_owner:=jwpos_private.is_owner(p_owner,p_actor);select role into memberrole from public.jwpos_memberships where owner_id=p_owner and outlet_id=p_outlet and user_id=p_actor and active;
-- Serialize writes per outlet, including till, order numbering, fund balance and transitions.
perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text||':'||p_outlet::text,0));
select r.action,r.result into previous_action,result from jwpos_private.requests r where owner_id=p_owner and outlet_id=p_outlet and actor_id=p_actor and request_id=p_request;
if found then if previous_action<>p_action then raise exception 'REQUEST_ID_CONFLICT';end if;return result;end if;
if p_action='create_order' then
if not is_owner and memberrole not in ('cashier','supervisor') then raise exception 'FORBIDDEN';end if;
if length(trim(coalesce(p_data->>'customer',''))) not between 1 and 100 or jsonb_typeof(p_data->'items')<>'array' or jsonb_array_length(p_data->'items') not between 1 and 30 then raise exception 'INVALID_ORDER';end if;
phone:=nullif(p_data->>'phone','');consent:=coalesce((p_data->>'consent')::boolean,false);if consent and phone is null then raise exception 'PHONE_REQUIRED';end if;
-- Use the configured outlet code; translate the three legacy codes for new invoices only.
select case s.code when 'PLM' then 'JWPUL' when 'KLM' then 'JWKAL' when 'UBR' then 'JWUBE' else s.code end
 into strict code from public.jwpos_outlet_settings s where s.owner_id=p_owner and s.outlet_id=p_outlet and s.is_active;
if phone is not null then select * into customer from public.jwpos_customers where owner_id=p_owner and outlet_id=p_outlet and normalized_phone=phone;end if;
if customer.id is null then insert into public.jwpos_customers(owner_id,outlet_id,name,normalized_phone,created_by) values(p_owner,p_outlet,trim(p_data->>'customer'),phone,p_actor) returning * into customer;end if;
if phone is not null then insert into public.jwpos_wa_consents(owner_id,outlet_id,customer_id,normalized_phone,status,recorded_by) values(p_owner,p_outlet,customer.id,phone,case when consent then 'granted' else 'revoked' end,p_actor);end if;
for item in select value from jsonb_array_elements(p_data->'items') loop
select * into strict p from public.jwpos_prices where id=(item->>'price_id')::uuid and owner_id=p_owner and outlet_id=p_outlet and active and effective_from<=now() and (effective_to is null or effective_to>now());
select * into strict svc from public.jwpos_services where id=p.service_id and owner_id=p_owner and active;
qty:=(item->>'quantity')::numeric;if qty is null or qty<=0 or qty>10000 or qty<>round(qty,3) or (svc.unit<>'kg' and qty<>trunc(qty)) then raise exception 'INVALID_QUANTITY';end if;
bill:=greatest(qty,p.min_billable_quantity);line:=round(bill*p.unit_price);total:=total+line;mins:=greatest(mins,p.turnaround_minutes);items:=items||jsonb_build_array(jsonb_build_object('price_id',p.id,'name',svc.name,'unit',svc.unit,'quantity',qty,'billable',bill,'price',p.unit_price,'total',line));end loop;
insert into public.jwpos_order_counters(owner_id,outlet_id,business_date,last_seq) values(p_owner,p_outlet,day,1) on conflict(owner_id,outlet_id,business_date) do update set last_seq=public.jwpos_order_counters.last_seq+1 returning last_seq into ctr;
insert into public.jwpos_orders(owner_id,outlet_id,customer_id,order_no,client_request_id,due_at,subtotal,total,business_date,created_by,notes) values(p_owner,p_outlet,customer.id,code||'/'||to_char(day,'YYYYMMDD')||'/'||lpad(ctr::text,greatest(3,length(ctr::text)),'0'),p_request,now()+make_interval(mins=>mins),total,total,day,p_actor,coalesce(p_data->>'notes','')) returning * into o;
for item in select value from jsonb_array_elements(items) loop insert into public.jwpos_order_items(owner_id,outlet_id,order_id,price_id,service_name_snapshot,unit_snapshot,actual_qty,billable_qty,unit_price,line_total) values(p_owner,p_outlet,o.id,(item->>'price_id')::uuid,item->>'name',item->>'unit',(item->>'quantity')::numeric,(item->>'billable')::numeric,(item->>'price')::bigint,(item->>'total')::bigint);end loop;
insert into public.jwpos_receipts(owner_id,outlet_id,order_id,snapshot,issued_by) values(p_owner,p_outlet,o.id,jsonb_build_object('order_no',o.order_no,'customer',customer.name,'items',items,'total',total,'payment_state',o.payment_state,'due_at',o.due_at),p_actor);
perform jwpos_private.enqueue_wa(o.id,'receipt');result:=to_jsonb(o);
elsif p_action in ('start_order','ready_order','handover_order') then
select * into strict o from public.jwpos_orders where id=(p_data->>'order_id')::uuid and owner_id=p_owner and outlet_id=p_outlet for update;
if (p_data->>'row_version')::bigint is distinct from o.row_version then raise exception 'STALE_ORDER';end if;
if p_action='start_order' and o.status='RECEIVED' then target:='IN_PROGRESS';
elsif p_action='ready_order' and o.status='IN_PROGRESS' then if not exists(select 1 from public.jwpos_order_evidence where order_id=o.id and owner_id=p_owner and outlet_id=p_outlet and type='completion' and verified and deleted_at is null and expires_at>now()) then raise exception 'PHOTO_REQUIRED';end if; target:='READY';
elsif p_action='handover_order' and o.status='READY' and o.payment_state='PAID' then target:='HANDED_OVER';else raise exception 'INVALID_TRANSITION';end if;
insert into public.jwpos_order_events(owner_id,outlet_id,order_id,from_status,to_status,actor_user_id,request_id) values(p_owner,p_outlet,o.id,o.status,target,p_actor,p_request);
update public.jwpos_orders set status=target,row_version=row_version+1,ready_at=case when target='READY' then now() else ready_at end,handed_over_at=case when target='HANDED_OVER' then now() else handed_over_at end where id=o.id returning * into o;
if target='READY' then insert into public.jwpos_finance_events(owner_id,outlet_id,event_key,kind,source_type,source_id,amount,direction,business_date,actor_id) values(p_owner,p_outlet,o.id::text||':sale','sale_completed','order',o.id,o.total,'in',day,p_actor) on conflict(event_key) do nothing;perform jwpos_private.enqueue_wa(o.id,'ready');end if; result:=to_jsonb(o);
elsif p_action='open_shift' then
if not is_owner and memberrole not in('cashier','supervisor') then raise exception 'FORBIDDEN';end if; amount:=(p_data->>'amount')::bigint;if amount is null or amount<0 then raise exception 'INVALID_CASH';end if;
insert into public.jwpos_shifts(owner_id,outlet_id,opened_by,opening_cash,request_id) values(p_owner,p_outlet,p_actor,amount,p_request) returning * into sh;result:=to_jsonb(sh);
elsif p_action='cash_payment' then
if not is_owner and memberrole not in('cashier','supervisor') then raise exception 'FORBIDDEN';end if;
select * into strict o from public.jwpos_orders where id=(p_data->>'order_id')::uuid and owner_id=p_owner and outlet_id=p_outlet for update;
if o.status='CANCELLED' or o.payment_state not in('UNPAID','FAILED','EXPIRED') then raise exception 'PAYMENT_NOT_AVAILABLE';end if;
select * into strict sh from public.jwpos_shifts where id=(p_data->>'shift_id')::uuid and owner_id=p_owner and outlet_id=p_outlet and closed_at is null and (opened_by=p_actor or is_owner);
cash:=(p_data->>'cash_received')::bigint;if cash is null or cash<o.total then raise exception 'INSUFFICIENT_CASH';end if;
insert into public.jwpos_payments(owner_id,outlet_id,order_id,shift_id,channel,requested_amount,settled_amount,status,cash_received,cash_change,paid_at,created_by,request_id) values(p_owner,p_outlet,o.id,sh.id,'cash',o.total,o.total,'PAID',cash,cash-o.total,now(),p_actor,p_request) returning * into pay;
update public.jwpos_orders set payment_state='PAID',row_version=row_version+1 where id=o.id;
insert into public.jwpos_cash_movements(owner_id,outlet_id,shift_id,type,direction,amount,event_key,source_id) values(p_owner,p_outlet,sh.id,'sale_cash','in',o.total,pay.id::text||':cash',pay.id);
insert into public.jwpos_finance_events(owner_id,outlet_id,event_key,kind,source_type,source_id,amount,direction,business_date,actor_id) values(p_owner,p_outlet,pay.id::text||':received','payment_received','payment',pay.id,o.total,'in',day,p_actor);result:=to_jsonb(pay);
elsif p_action='qris_intent' then
if not is_owner and memberrole not in('cashier','supervisor') then raise exception 'FORBIDDEN';end if;
select * into strict o from public.jwpos_orders where id=(p_data->>'order_id')::uuid and owner_id=p_owner and outlet_id=p_outlet for update;
if o.status='CANCELLED' or o.payment_state not in('UNPAID','FAILED','EXPIRED') then raise exception 'PAYMENT_NOT_AVAILABLE';end if;
new_id:=gen_random_uuid();insert into public.jwpos_payments(id,owner_id,outlet_id,order_id,channel,provider,environment,merchant_order_id,requested_amount,status,created_by,request_id) values(new_id,p_owner,p_outlet,o.id,'qris','midtrans','sandbox','jwpos-'||new_id::text,o.total,'PENDING',p_actor,p_request) returning * into pay;
update public.jwpos_orders set payment_state='PENDING',row_version=row_version+1 where id=o.id;result:=to_jsonb(pay);
elsif p_action='close_shift' then
select * into strict sh from public.jwpos_shifts where id=(p_data->>'shift_id')::uuid and owner_id=p_owner and outlet_id=p_outlet and closed_at is null and (opened_by=p_actor or is_owner) for update;
select sh.opening_cash+coalesce(sum(case m.direction when 'in' then m.amount else -m.amount end),0) into expected from public.jwpos_cash_movements m where m.shift_id=sh.id;
amount:=(p_data->>'counted_cash')::bigint;if amount is null or amount<0 or (amount<>expected and length(trim(coalesce(p_data->>'reason','')))=0) then raise exception 'COUNT_AND_REASON_REQUIRED';end if;
update public.jwpos_shifts set closed_at=now(),closed_by=p_actor,counted_cash=amount,expected_cash=expected,variance=amount-expected,discrepancy_reason=p_data->>'reason' where id=sh.id returning * into sh;result:=to_jsonb(sh);
elsif p_action='fund_topup' then
if not is_owner then raise exception 'OWNER_REQUIRED';end if;amount:=(p_data->>'amount')::bigint;if amount is null or amount<=0 then raise exception 'INVALID_AMOUNT';end if;
select * into fund from public.jwpos_petty_funds where owner_id=p_owner and outlet_id=p_outlet and active for update;if fund.id is null then insert into public.jwpos_petty_funds(owner_id,outlet_id,approved_by) values(p_owner,p_outlet,p_actor) returning * into fund;end if;
insert into public.jwpos_petty_movements(owner_id,outlet_id,fund_id,type,direction,amount,event_key,actor_id,business_date) values(p_owner,p_outlet,fund.id,'topup','in',amount,p_request::text||':topup',p_actor,day);result:=to_jsonb(fund);
elsif p_action='draft_expense' then
select * into strict fund from public.jwpos_petty_funds where owner_id=p_owner and outlet_id=p_outlet and active for update;
amount:=(p_data->>'amount')::bigint;
insert into public.jwpos_petty_expenses(id,owner_id,outlet_id,fund_id,category,amount,vendor,description,business_date,status,submitted_by,request_id,quantity,quantity_unit) values(gen_random_uuid(),p_owner,p_outlet,fund.id,coalesce(nullif(trim(p_data->>'category'),''),'Petty Cash'),amount,nullif(trim(p_data->>'vendor'),''),p_data->>'description',day,'DRAFT',p_actor,p_request,nullif(p_data->>'quantity','')::numeric,nullif(p_data->>'unit','')) returning * into e;result:=to_jsonb(e);
elsif p_action='submit_expense' then
select * into strict e from public.jwpos_petty_expenses where id=(p_data->>'expense_id')::uuid and owner_id=p_owner and outlet_id=p_outlet and status='DRAFT' and (submitted_by=p_actor or is_owner) for update;
if not exists(select 1 from public.jwpos_expense_evidence where expense_id=e.id and verified and deleted_at is null and expires_at>now()) then raise exception 'PHOTO_REQUIRED';end if;
select * into strict fund from public.jwpos_petty_funds where id=e.fund_id and active for update;select fund.opening_balance+coalesce(sum(case m.direction when 'in' then m.amount else -m.amount end),0) into balance from public.jwpos_petty_movements m where m.fund_id=fund.id;if balance<e.amount then raise exception 'INSUFFICIENT_PETTY_CASH';end if;
update public.jwpos_petty_expenses set status='SUBMITTED',submitted_at=now() where id=e.id returning * into e;
insert into public.jwpos_petty_movements(owner_id,outlet_id,fund_id,type,direction,amount,event_key,expense_id,actor_id,business_date) values(p_owner,p_outlet,fund.id,'spend','out',e.amount,e.id::text||':spend',e.id,p_actor,day);
insert into public.jwpos_finance_events(owner_id,outlet_id,event_key,kind,source_type,source_id,amount,direction,business_date,actor_id) values(p_owner,p_outlet,e.id::text||':expense','expense','expense',e.id,e.amount,'out',day,p_actor);result:=to_jsonb(e);
elsif p_action='review_expense' then
if not is_owner then raise exception 'OWNER_REQUIRED';end if;target:=p_data->>'status';if target not in('APPROVED','NEEDS_REVISION') or (target='NEEDS_REVISION' and length(trim(coalesce(p_data->>'reason','')))=0) then raise exception 'INVALID_REVIEW';end if;
update public.jwpos_petty_expenses set status=target,reviewed_at=now(),reviewed_by=p_actor,rejection_reason=p_data->>'reason' where id=(p_data->>'expense_id')::uuid and owner_id=p_owner and outlet_id=p_outlet and status='SUBMITTED' returning * into e;if not found then raise exception 'EXPENSE_NOT_FOUND';end if;result:=to_jsonb(e);
else raise exception 'UNSUPPORTED_ACTION';end if;
insert into jwpos_private.audit_log(actor_id,owner_id,outlet_id,action,target_id,request_id) values(p_actor,p_owner,p_outlet,p_action,(result->>'id')::uuid,p_request);
insert into jwpos_private.requests(owner_id,outlet_id,actor_id,request_id,action,result) values(p_owner,p_outlet,p_actor,p_request,p_action,result);return result;
end $$;
revoke all on function public.jwpos_command(uuid,uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;grant execute on function public.jwpos_command(uuid,uuid,uuid,uuid,text,jsonb) to service_role;
-- Accept only provider-verified status from a server worker; gross match and terminal state protect duplicate/out-of-order callbacks.
create function public.jwpos_qris_status(p_merchant_order text,p_provider_id text,p_amount bigint,p_status text,p_event_key text) returns jsonb language plpgsql set search_path='' as $$
declare pay public.jwpos_payments%rowtype; day date:=(now() at time zone 'Asia/Jakarta')::date; target text;
begin select * into strict pay from public.jwpos_payments where merchant_order_id=p_merchant_order and channel='qris' and environment='sandbox' for update;if p_amount<>pay.requested_amount then raise exception 'PAYMENT_AMOUNT_MISMATCH';end if;
insert into jwpos_private.payment_events(event_key,payment_id,provider_status) values(p_event_key,pay.id,p_status) on conflict(event_key) do nothing;if not found then return to_jsonb(pay);end if;
if pay.status<>'PENDING' then return to_jsonb(pay);end if;
target:=case p_status when 'settlement' then 'PAID' when 'expire' then 'EXPIRED' when 'cancel' then 'FAILED' when 'deny' then 'FAILED' else 'PENDING' end;
if target='PENDING' then return to_jsonb(pay);end if;
update public.jwpos_payments set status=target,provider_transaction_id=p_provider_id,settled_amount=case when target='PAID' then p_amount else null end,paid_at=case when target='PAID' then now() else null end where id=pay.id returning * into pay;
update public.jwpos_orders set payment_state=target,row_version=row_version+1 where id=pay.order_id and payment_state='PENDING';if target='PAID' then insert into public.jwpos_finance_events(owner_id,outlet_id,event_key,kind,source_type,source_id,amount,direction,business_date) values(pay.owner_id,pay.outlet_id,pay.id::text||':received','payment_received','payment',pay.id,p_amount,'in',day) on conflict(event_key) do nothing;end if;return to_jsonb(pay);end $$;
revoke all on function public.jwpos_qris_status(text,text,bigint,text,text) from public,anon,authenticated;grant execute on function public.jwpos_qris_status(text,text,bigint,text,text) to service_role;
commit;
