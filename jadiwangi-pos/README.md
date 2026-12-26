# Jadiwangi POS — Connected v0.3.2

**Dokumentasi terkini (26 Desember 2026): [PRD v2.8](docs/PRD.md)**. Profil EAS connected menghasilkan APK internal live; preview tetap terisolasi. QRIS Static didukung; Midtrans Payment Link belum aktif. Lihat [integrasi bersama](docs/shared-integration.md).

Catatan versi di bawah adalah histori pengembangan, bukan konfigurasi runtime terkini. PRD v2.8 mengesampingkan instruksi lama yang bertentangan.

# Jadiwangi POS Android — v0.1.0

Separate Android app `app.jadiwangi.pos`, same repository as the existing Jadiwangi Owner. Original Owner source and its Supabase production project have NOT been changed. PRD v1.2: https://docs.google.com/document/d/1z8xxzEp2qOT3D5Poft-QSxRZ5MZh4GPb_o3HCqArdQU/edit

## What is implemented
- Working, isolated local test workflow: outlet selector, dashboard, order/customer forms, minimum billing separate from actual quantity, receipt, status transitions, actual camera/photo capture, cash/change, explicitly simulated QRIS, WhatsApp receipt/ready message previews, 10 expense categories, petty-fund simulation/top-up vs spend, required evidence, cash shift and variance. No real messages, payments, or production writes. Test data is local; do not enter customer information or business transactions in this version.
- Native photo acquisition/compression and 2-calendar-month local photo expiry on opening the app. Original uploaded POS logo as app icon and header. Phone/tablet and web layout. The app never claims remote photo upload in preview.
- Staging PostgreSQL migrations and Edge Functions for separate outlet-authorized roles, scoped reads, immutable finance events, idempotent commands, order and expense evidence, cash, QRIS sandbox intent/callback verification, WA outbox, photo deletion job. SQL tests use a local PGlite database with synthetic users and an explicit Auth/Storage stub. See tests/database.test.mjs. Owner code is untouched. This is not a deployed backend.

## Run
```
npm ci
npm test
npx expo start
npx expo export --platform android
```
For an internal Android APK use the separate EAS project/preview profile; never use the existing Owner EAS project. No store release requested. The `preview` build is local test data only. Production profile is reserved and not authorized for publishing.

## Not ready for production
The Android UI is currently a local preview; endpoint integration, actual staff login, approved outlet catalog and live read/write adapters still require staging UAT. Staging backend has not been deployed. No real Supabase accounts, photos, payment credentials or customer numbers committed. Do not apply migrations on the Owner project before backup, separate staging, role and evidence integration UAT and owner signoff. Promotions, refunds, reconciliation rules and full owner dashboard/ledger integration remain to implement/test. Existing historical monthly reports must not be double-counted. No payment gateway charges or messages are to be sent without a configured test environment and approved test accounts/recipient consent. 

## Staging backend
1. Provision a separate authorized staging Supabase project (do not reuse production). Apply existing `../jadiwangi-app/supabase/migrations` to fresh staging then `supabase/migrations`. Seed synthetic approved Owner + outlet codes/prices, memberships, balance, and WA templates; do not copy business data. `jw2` restrictive policies remain unchanged. `jwpos_command` is service-role only; authenticated Edge API verifies JWT plus membership then SQL rechecks membership. No broad storage read/write policy.
2. Deploy only reviewed functions, set `POS_STAGE_ENABLED=true` on staging, `POS_MIDTRANS_ENV=sandbox` and official sandbox keys `POS_MIDTRANS_SERVER_KEY`, `POS_MIDTRANS_SIGNATURE_SECRET` as encrypted secrets. Never set production values; callback must match official account signature mechanism (older integration may differ). Confirm existing integration and activated channels; test explicit settlement, expiry, duplicate, amount mismatch before any live use. The official provider response must match DB. Production credentials are never in app or repo.
3. WhatsApp worker is disabled unless `POS_WA_SANDBOX_ENABLED=true` and a test recipient allowlist plus Meta Business Platform token/phone ID/version/webhook secrets exist. Use approved draft template with matching number and ordering of parameters; only opt-in test recipients. `unknown` is reconciled manually; do not re-send blindly. No existing webhook/phone settings are changed. Review business/utility template and cost before enabling.
4. Schedule `pos-purge-evidence` daily on approved staging with secret `POS_JOB_SECRET`; start dry-run (default). Real delete `dry_run:false` only after review. Verify older photos and thumbnail handling (current implementation stores one compressed image without thumbnail), preserve metadata, honor disputes and keep original financial documents outside operational photos; expense evidence is held until source document archival confirmed. Do not activate production cron or automatic deletion in production before approval.
5. Test real Android camera, signed URL, RLS two outlets with actual Auth/Storage (local PGlite tests do not replace live staging), sandbox callback, and service function deployment. Then wire staging Android client and Owner app reporting (POS canonical events vs legacy manual ledger, cutoff, refund accounting), audit and UAT. No production dependency on Emergent or Google Sheets.
