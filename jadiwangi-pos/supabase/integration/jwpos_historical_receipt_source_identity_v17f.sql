-- Legacy export reused some printed note numbers. Archive identity is the immutable source month + header row.
-- Preserve original printed note number and connect each line to its exact receipt, never merge reused labels.
alter table jwpos_shared.historical_receipt_items add column month date, add column receipt_source_row integer;
update jwpos_shared.historical_receipt_items i set month=r.month,receipt_source_row=r.source_row
from jwpos_shared.historical_receipts r where r.outlet_id=i.outlet_id and r.note_no=i.note_no;
alter table jwpos_shared.historical_receipt_items alter column month set not null,alter column receipt_source_row set not null;
alter table jwpos_shared.historical_receipt_items drop constraint historical_receipt_items_outlet_id_note_no_fkey,drop constraint historical_receipt_items_pkey;
alter table jwpos_shared.historical_receipts drop constraint historical_receipts_pkey,drop constraint historical_receipts_outlet_id_month_source_row_key;
alter table jwpos_shared.historical_receipts add primary key(outlet_id,month,source_row);
alter table jwpos_shared.historical_receipts add constraint historical_receipt_source_label_unique unique(outlet_id,month,source_row,note_no);
alter table jwpos_shared.historical_receipt_items add primary key(outlet_id,month,receipt_source_row,source_row), add constraint historical_receipt_items_header_fk foreign key(outlet_id,month,receipt_source_row,note_no) references jwpos_shared.historical_receipts(outlet_id,month,source_row,note_no);
create index historical_receipts_printed_note_idx on jwpos_shared.historical_receipts(outlet_id,note_no);
comment on column jwpos_shared.historical_receipts.note_no is 'Printed legacy note number; may repeat, not a unique archive identity.';
