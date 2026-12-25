-- Owner-confirmed 25 Dec 2026. Applied to Jadiwangi Operations separately.
insert into public.jwpos_service_catalog(owner_id,outlet_id,code,category,item_name,unit,unit_price,turnaround_minutes,speed,minimum_quantity,kind,source_note,source_document)
select o.owner_id,o.id,v.code,v.category,'Softener',v.unit,1000,null,'addon',v.minimum_quantity,'addon',v.source_note,'Owner confirmation 2026-12-25'
from public.jw2_outlets o cross join (values
('softener-kg','Kiloan','kg',5,'Owner konfirmasi: Softener Rp1.000/kg mengikuti minimum order kiloan 5 kg.'),
('softener-premium','Premium Care','pcs',1,'Owner konfirmasi: Softener Premium Care +Rp1.000 per barang, kecuali Karpet & Gorden (termasuk Vitrase Gorden).')
) v(code,category,unit,minimum_quantity,source_note)
where lower(trim(o.name))='pulomas'
on conflict(owner_id,outlet_id,code) do update set source_note=excluded.source_note;
