begin;
-- Apply during coordinated live release, after v21. Historical records stay
-- separate unless confirmed. Real orders reference their exact normalized ID.
create function jwpos_shared.attach_order_customer_parent() returns trigger
language plpgsql security definer set search_path='' as $$
declare own uuid;phone text:=jwpos_shared.normalize_directory_phone(new.snapshot->>'phone');
begin
 if phone is null then return new;end if;
 select owner_id into strict own from public.jw2_outlets where id=new.outlet_id;
 insert into jwpos_shared.customer_phone_parent(owner_id,phone_id) values(own,phone) on conflict do nothing;
 insert into jwpos_shared.customer_order_child(order_id,outlet_id,owner_id,phone_id)
 values(new.id,new.outlet_id,own,phone)
 on conflict(order_id) do update set outlet_id=excluded.outlet_id,owner_id=excluded.owner_id,phone_id=excluded.phone_id,linked_at=now();
 return new;
end $$;
revoke all on function jwpos_shared.attach_order_customer_parent() from public,anon,authenticated;
create trigger customer_order_link_insert after insert on jwpos_shared.orders for each row execute function jwpos_shared.attach_order_customer_parent();
create trigger customer_order_link_corrected after update of snapshot on jwpos_shared.orders for each row
 when (old.snapshot->>'phone' is distinct from new.snapshot->>'phone') execute function jwpos_shared.attach_order_customer_parent();
commit;
