-- Preserve complete historical financial archive even when no valid source mobile exists.
-- NULL phone_id is deliberately unlinked; never fabricate a parent or expose it in POS search.
alter table jwpos_shared.historical_receipts alter column phone_id drop not null;
comment on column jwpos_shared.historical_receipts.phone_id is 'Verified normalized source phone parent; NULL means source phone invalid or unavailable, not a POS customer profile.';
