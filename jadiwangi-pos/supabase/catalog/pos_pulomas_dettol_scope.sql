-- Owner confirmed the Rp2,000 add-on applies to every Premium Care category.
-- Applied to Jadiwangi Operations 2026-12-25. Meter-based charge basis awaits confirmation.
update public.jwpos_service_catalog c
set source_note='Owner konfirmasi 25 Desember 2026: Add on Dettol +Rp2.000 berlaku seluruh Premium Care. Untuk layanan tarif per meter, basis pengenaan per meter atau per barang belum dikonfirmasi.'
from public.jw2_outlets o
where c.owner_id=o.owner_id and c.outlet_id=o.id and o.name='Pulomas' and c.code='dettol-premium' and c.unit_price=2000;
