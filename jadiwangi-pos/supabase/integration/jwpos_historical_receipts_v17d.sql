-- Historical invoice import schema, independent of live POS orders and financial summaries.
-- Already applied to Jadiwangi Operations when the 2026 archive was imported.
-- Receipt amounts are stored as source fields: net = billed - discount; received = paid - change.
-- Do not add these records to live POS revenue or duplicate monthly customer aggregates.
-- Source data is not committed; exact normalized receipt phone links to the customer parent.
create table jwpos_shared.historical_receipt_months (
 outlet_id uuid not null references public.jw2_outlets(id), month date not null check(extract(day from month)=1), source_file text not null, source_sha256 text not null check(source_sha256 ~ '^[0-9a-f]{64}$'), note_count integer not null check(note_count>=0), item_count integer not null check(item_count>=0), billed_total bigint not null check(billed_total>=0), paid_total bigint not null check(paid_total>=0), outstanding_total bigint not null check(outstanding_total>=0), change_total bigint not null check(change_total>=0), imported_at timestamptz not null default now(), primary key(outlet_id,month)
);
create table jwpos_shared.historical_receipts (
 owner_id uuid not null, outlet_id uuid not null, month date not null, note_no text not null check(length(btrim(note_no))>0), source_row integer not null check(source_row>=8), customer_name text not null check(length(btrim(customer_name))>0), phone_id text not null, created_at timestamptz not null, finished_at timestamptz, status text not null, online boolean not null, delivery boolean not null, package boolean not null, balance boolean not null, discount bigint, package_discount bigint, product_total bigint, rounding bigint, delivery_fee bigint, billed bigint not null check(billed>=0), paid bigint not null check(paid>=0), outstanding bigint not null check(outstanding>=0), change bigint not null check(change>=0), fragrance text, primary key(outlet_id,note_no), unique(outlet_id,month,source_row), foreign key(outlet_id,month) references jwpos_shared.historical_receipt_months(outlet_id,month), foreign key(owner_id,outlet_id) references public.jw2_outlets(owner_id,id), foreign key(owner_id,phone_id) references jwpos_shared.customer_phone_parent(owner_id,phone_id), check((created_at at time zone 'Asia/Jakarta')::date>=month and (created_at at time zone 'Asia/Jakarta')::date<(month+interval '1 month')::date)
);
create table jwpos_shared.historical_receipt_items (
 outlet_id uuid not null, note_no text not null, source_row integer not null check(source_row>=8), service text not null check(length(btrim(service))>0), quantity numeric not null check(quantity>=0), unit text not null, status text not null, primary key(outlet_id,note_no,source_row),foreign key(outlet_id,note_no) references jwpos_shared.historical_receipts(outlet_id,note_no)
);
create index historical_receipts_phone_idx on jwpos_shared.historical_receipts(owner_id,phone_id,created_at desc);
create index historical_receipts_outlet_month_idx on jwpos_shared.historical_receipts(outlet_id,month);
alter table jwpos_shared.historical_receipt_months enable row level security;
alter table jwpos_shared.historical_receipts enable row level security;
alter table jwpos_shared.historical_receipt_items enable row level security;
revoke all on jwpos_shared.historical_receipt_months,jwpos_shared.historical_receipts,jwpos_shared.historical_receipt_items from public,anon,authenticated;
