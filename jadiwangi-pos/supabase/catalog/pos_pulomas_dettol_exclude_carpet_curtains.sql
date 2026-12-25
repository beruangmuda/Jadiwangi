-- Owner clarified carpet and curtains do not use Dettol. Applied 2026-12-25.
update public.jwpos_service_catalog c
set source_note='Owner konfirmasi 25 Desember 2026: Add on Dettol +Rp2.000 per pcs untuk seluruh Premium Care kecuali Karpet & Gorden (termasuk Vitrase Gorden); tidak tersedia untuk kategori tersebut.'
from public.jw2_outlets o
where c.owner_id=o.owner_id and c.outlet_id=o.id and o.name='Pulomas' and c.code='dettol-premium' and c.unit_price=2000;
