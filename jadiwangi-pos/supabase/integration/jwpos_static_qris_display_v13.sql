begin;
-- Private merchant QRIS card per outlet. Original image is provisioned separately
-- by the Owner (never bundled in source or served to an unauthenticated client).
create table jwpos_shared.static_qris_display(
 outlet_id uuid primary key references public.jw2_outlets(id),
 image_jpeg bytea not null check(octet_length(image_jpeg) between 16 and 409600
 and encode(substring(image_jpeg from 1 for 2),'hex')='ffd8'
 and encode(substring(image_jpeg from octet_length(image_jpeg)-1 for 2),'hex')='ffd9'),
 updated_at timestamptz not null default now()
);
alter table jwpos_shared.static_qris_display enable row level security;
revoke all on jwpos_shared.static_qris_display from public,anon,authenticated;

create function jwpos_shared.read_static_qris_display(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or jwpos_shared.role_for(p_outlet) is null then raise exception 'OUTLET_FORBIDDEN' using errcode='42501';end if;
 select jsonb_build_object('outletId',outlet_id,'mimeType','image/jpeg','base64',replace(encode(image_jpeg,'base64'),chr(10),''),'updatedAt',updated_at) into result from jwpos_shared.static_qris_display where outlet_id=p_outlet;
 return result;
end $$;
revoke all on function jwpos_shared.read_static_qris_display(uuid) from public,anon;
grant execute on function jwpos_shared.read_static_qris_display(uuid) to authenticated;
create function public.jwpos_static_qris_display(p_outlet uuid) returns jsonb language sql stable security invoker set search_path='' as $$select jwpos_shared.read_static_qris_display(p_outlet)$$;
revoke all on function public.jwpos_static_qris_display(uuid) from public,anon;
grant execute on function public.jwpos_static_qris_display(uuid) to authenticated;
commit;
