begin;
-- Maintain the existing invoker wrapper and privileges. New clients send expectedDay
-- to reject a stale closing tap that crosses midnight; older clients remain compatible.
create or replace function public.jwpos_sync(p_outlet uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_action='close' and p_data ? 'expectedDay' and (p_data->>'expectedDay') is distinct from ((now() at time zone 'Asia/Jakarta')::date)::text then
  raise exception 'CLOSING_DAY_CHANGED: Hari sudah berganti. Periksa rekap hari ini sebelum closing.';
 end if;
 return jwpos_shared.command(p_outlet,p_action,p_data);
end $$;
revoke all on function public.jwpos_sync(uuid,text,jsonb) from public,anon;
grant execute on function public.jwpos_sync(uuid,text,jsonb) to authenticated;
commit;
