# Jadiwangi App — PRD

## Problem Statement
Aplikasi POS untuk Jadiwangi Laundry ("Jadiwangi App") dengan 3 peran: Owner (akses penuh), Pegawai (antrian/produksi + antar-jemput), Pelanggan (order + QRIS + ranking). Mulai dari tampilan Owner.

## Tech & Architecture
- Frontend: Expo Router (React Native), react-query, reanimated, react-native-svg (charts), MDI icons, Fredoka + Nunito fonts. Theme lavender (#A78BFA) + vivid azure (#0096FF).
- Backend: FastAPI + asyncpg → **Supabase Postgres** (transaction pooler ap-southeast-1). Semua route `/api/*`. Skema dibuat & data contoh di-seed otomatis saat start.
- Auth: peran + PIN (disimpan di local storage). QRIS: gambar statis + konfirmasi manual.

## User Personas
1. Owner — pantau performa, laporan, keuangan, kelola master data & outlet.
2. Pegawai (admin/produksi/kurir) — terima order, jalankan pipeline, antar-jemput.
3. Pelanggan — buat order, bayar QRIS, lihat ranking.

## Core Requirements (static)
- Owner Home: transaksi hari ini (kg/pcs + pelanggan), pendapatan & omzet, grafik trend bulan ini, antrian (dikerjakan/siap/lewat SLA), Top Layanan.
- Buat Order (Owner & Pegawai), Laporan (Keuangan/Transaksi/Pegawai/Pelanggan), Keuangan (pengeluaran, koreksi), Setting (pelanggan, outlet, produk, pegawai+hak akses, ganti outlet).
- Pegawai: hitung transaksi, pipeline cuci→pengering→setrika→lipat&packing→siap→selesai, antar-jemput.
- Pelanggan: order, QRIS, ranking/leaderboard.

## Implemented (2026-06)
- [x] Login peran + PIN (Owner/Pegawai/Pelanggan) dengan keypad & animasi.
- [x] Owner tabs: Beranda (dashboard lengkap + chart SVG), Order (pipeline + FAB), Laporan (4 segmen), Setelan (hub + ganti outlet + logout).
- [x] Buat Order modal: pilih pelanggan/outlet, layanan +/- stepper, jenis pengambilan, sheet QRIS statis (bayar sekarang / nanti).
- [x] Pipeline order: advance stage, bayar, batal (dengan alasan), SLA timer & badge overdue.
- [x] Manage screens: Tambah Pelanggan, Produk & Layanan (add/edit/toggle), Pegawai + hak akses, Edit Outlet (3 cabang), Pencatatan Pengeluaran, Koreksi Keuangan.
- [x] Pegawai tabs: Antrian (statistik + pipeline) + Antar Jemput (pickup/delivery).
- [x] Pelanggan: leaderboard (podium top 3 + klasemen + my rank) + Order Sekarang.
- [x] Backend: outlets/services/customers/employees/orders/transactions/expenses/adjustments/leaderboard/dashboard/reports. Data contoh: 3 outlet, 8 layanan, 25 pelanggan, 6 pegawai, ~250 order sebulan, pengeluaran.
- [x] Testing: 28/28 backend pytest + smoke frontend semua peran PASS.

## Update (2026-06, iterasi 2)
- [x] Logo image Jadiwangi tampil di header (Login, Beranda Owner, Setelan, Pelanggan) — branding konsisten.
- [x] Tombol Keluar kembali ke halaman login untuk semua peran.
- [x] Filter periode Laporan: Hari Ini / Minggu Ini / Bulan Ini (frm/to diteruskan ke 4 endpoint laporan; angka berubah sesuai periode).
- [x] Bayar dengan Saldo Deposit di Buat Order: tombol muncul bila deposit cukup; deduksi + transaksi atomik (rollback bila gagal); saldo tidak cukup → error 400.
- [x] Robustness: validasi format tanggal (400), transaksi DB atomik untuk pembayaran.
- [x] Testing iterasi 2: 35/36 backend + semua alur frontend PASS.

## Update (2026-06, iterasi 3)
- [x] Login diganti: **satu form Username + Kata Sandi** (tanpa pilihan peran). Owner & pegawai pre-registered; ada **Daftar sebagai Pelanggan** (registrasi mandiri).
- [x] Auth aman: bcrypt (rounds=12) di Supabase; endpoint /api/auth/login & /api/auth/register; hash tidak pernah dikirim ke klien; kredensial di-backfill otomatis (owner/owner123, pegawai username+pegawai123, pelanggan seed +pelanggan123).
- [x] Manage Pegawai: input Username + Kata Sandi (bukan PIN lagi).
- [x] Font diganti ke **Poppins** (heading/angka) + Nunito (body) → angka tidak lagi terpotong; ditambah adjustsFontSizeToFit pada nominal besar.
- [x] Grafik Trend: legend jelas, garis **Omzet = merah**, **Pendapatan = biru**, garis lebih rapi + titik data.
- [x] Verifikasi e2e: login owner, registrasi+login pelanggan, dashboard, chart — semua OK.

## Update (2026-06, iterasi 4)
- [x] Ukuran angka nominal dikecilkan & diproporsionalkan agar tidak terpotong: Beranda Pendapatan (17px) & Omzet (15px); Laporan tileValue (15px) & Laba Bersih (22px). Tambah minimumFontScale pada adjustsFontSizeToFit. Verifikasi: Rp13.892.000 dst tampil penuh.

## Update (2026-06, iterasi 5)
- [x] Pricelist per outlet dimasukkan ke DB (Depok/Kalimulya 41, Jakarta/Pulomas 43, Bandung/Ujungberung 43 layanan) sesuai gambar pricelist resmi.
- [x] Tabel services ditambah kolom: outlet_id, price_express, duration, duration_express, min_kg. Endpoint /services bisa difilter per outlet.
- [x] Model 1 item = 2 harga (Reguler & Express) + toggle saat Buat Order; kategori dikelompokkan (Kiloan, Add-on, Bed Cover, Selimut, dst).
- [x] Layar Produk & Layanan: tab outlet, tampil 2 harga + durasi, form lengkap (harga reg/express, durasi, min kg).
- [x] Data contoh (order/transaksi/pengeluaran) di-reset & di-generate ulang per outlet dengan pricelist baru (guard pricelist_v).

## Update (2026-06, iterasi 6)
- [x] Laporan Keuangan: filter rentang tanggal KUSTOM (kalender DateRangeSheet, from–to) + kartu "Uang Masuk per Metode" (Tunai/QRIS/E-Money/Saldo Deposit).
- [x] Laporan Transaksi: total transaksi + Total Kiloan (kg) + Total Satuan (pcs) + Total Meter (m).
- [x] Laporan Pegawai: produksi per-pegawai (cuci kg, setrika kg, jumlah nota) dari work_logs + input "Upah per Kg" untuk estimasi gaji kiloan (disimpan lokal jw_wage_per_kg).
- [x] Buat Order: pemilih metode bayar Tunai/QRIS/E-Money.
- [x] Pipeline Pegawai: saat pegawai menuntaskan tahap cuci/setrika, kiloan nota diatribusikan ke pegawai tsb (work_logs) → dasar penggajian.
- [x] Reseed pricelist_v=5 menghasilkan metode bayar bervariasi + work_logs contoh. Teruji backend 9/9 + regресi 17/17 + alur frontend semua PASS.

## Update (2026-06, iterasi 7)
- [x] Laporan Pegawai: "Upah per Kg" dihapus — kartu "Produksi per Pegawai" kini hanya menampilkan kg cuci & kg setrika + jumlah nota.
- [x] Menu baru Setelan → Keuangan → **Gaji Pegawai** (/manage/gaji): tab outlet + pilih bulan + kartu gaji per pegawai (breakdown lengkap) + modal ubah Lembur & Perjalanan Dinas.
- [x] Backend GET /api/payroll & POST /api/payroll/manual. Komponen: gaji pokok, tunjangan kasir, kehadiran (dari login pegawai), uang makan=15rb×(hadir+lembur), bonus cuci=((kg)+(pcs×5))/10×3000, bonus setrika=(kg+pcs)×1000, antar jemput=5rb×trip, kasbon (potongan), perjalanan dinas.
- [x] Pegawai: field Gaji Pokok & Tunjangan Kasir (Setelan → Pegawai). Login pegawai mencatat kehadiran (1/hari). advance() simpan unit_qty + log trip kurir (pickup/delivery).
- [x] Reseed pricelist_v=7: gaji contoh, kehadiran bulan berjalan, work_logs+unit_qty, trip kurir. Teruji backend 11/11 + regресi 26/26 + frontend semua PASS. Bug sinkron outlet awal di /manage/gaji sudah difix (useEffect).

## Update (2026-06, iterasi 8)
- [x] Beranda: TrendChart diberi label & angka sumbu Y (rupiah, interval 0–100%) + angka tanggal sumbu X; judul dinamis "Trend <bulan>".
- [x] Beranda: badge "X pelanggan" bisa diklik → layar Transaksi Hari Ini (/hari-ini) berisi nota masuk hari ini + ringkasan omzet. Pembatalan nota HANYA untuk owner (pegawai tidak bisa; OrdersPipeline canCancel=false).
- [x] Beranda: kartu Top 3 Pelanggan bulan ini (nama, kiloan, biaya).
- [x] Setelan → Database Pelanggan: kelola pelanggan (cari, tambah/edit dgn Alamat) + statistik per pelanggan (total kg, jumlah transaksi, total belanja) + detail (poin, deposit, transaksi pertama & terakhir, riwayat order).
- [x] Backend: kolom address di customers, agregat di /customers, /customers/{id}/detail, filter today di /orders, top_customers di /dashboard. Teruji 13/13 + regresi 37/37 PASS.

## Update (2026-06, iterasi 9) — Tampilan Pelanggan (bertahap 1→5)
- [x] FASE 1 — Buat Permintaan Awal: layar /permintaan (pilih kategori layanan multi + estimasi jumlah stepper, metode Antar Sendiri/Dijemput/Diantar + alamat, catatan). Backend: status baru 'requested' (Menunggu Ditimbang) & 'quoted' (Menunggu Persetujuan), kolom orders.is_request/request_items/address, outlets.review_url (diisi link Google review per outlet), POST /orders/request, filter customer_id di /orders. Customer home: CTA "Buat Permintaan Laundry" + bagian "Pesanan Saya" (tracking dasar). Verified end-to-end.
- [ ] FASE 2 — Persetujuan Nota & Bayar (pegawai timbang+quote → customer approve → QRIS/Cash/Coin)
- [ ] FASE 3 — Tracking detail & Riwayat
- [ ] FASE 4 — Coin/Deposit (top up 50/100/250/500rb→530rb, 1rp=1coin, diskon 10% pakai coin, kadaluarsa 3 bln)
- [x] FASE 5 — Rating (Google review link 4-5★ + promo pelanggan pertama; 1-2★ komplain ke owner) + Promo dikelola owner

## Update (2026-06, iterasi 10) — Struktur Pelanggan: Outlet, Tab Bar, Peringkat, Bayar
- [x] Pendaftaran pelanggan WAJIB pilih outlet (OutletPicker di /login mode Daftar; POST /auth/register menolak tanpa outlet_id valid). Harga/pricelist selalu mengikuti outlet pelanggan — pelanggan tidak bisa membandingkan outlet lain.
- [x] Pelanggan lama tanpa outlet: gate "Pilih Outlet" muncul sebelum halaman order (PATCH /api/customers/{id}/outlet), pricelist tidak diperlihatkan lebih dulu.
- [x] Menu bar bawah pelanggan = 3 tab (grup `app/(customer)`): **Home** (Promo saat ini, Saldo Coin, Pantau Ordermu, Klasemen), **Bayar**, **Pickup/Delivery**. Layar lama /customer & /permintaan dihapus.
- [x] Peringkat: hanya posisi saya (#N dari M pelanggan di outlet) + Poin + Total Kg; peserta lain nama/poin disamarkan (mask '•' dari backend + opacity). Nominal total belanja tidak lagi ditampilkan.
- [x] Aturan poin: 1 kg = 1 poin, 1 satuan = 2 poin, Bed Cover = 1 poin, order express bonus +2 poin (kolom orders.express). /api/leaderboard dihitung dinamis dari order_items.
- [x] Tab Bayar: daftar tagihan (GET /orders?unpaid=true), rincian item + total, tombol "Setujui Nota" (status quoted), metode QRIS / Tunai / Coin. Coin otomatis diskon 10% & memotong saldo (kolom orders.discount/paid_amount). Empty state "Belum ada tagihan".
- [x] Promo: tabel `promos` + GET/POST/PUT/DELETE /api/promos (2 promo contoh per outlet), tampil di Home pelanggan. UI kelola promo untuk owner masih backlog.
- Teruji: backend 17/17 baru + 37/37 regresi PASS, frontend semua flow PASS (iteration_7.json).

## Update (2026-06, iterasi 11) — Coin Top-up, Promo Owner, Ulasan & Riwayat
- [x] **Top-up Coin**: paket 50rb/100rb/250rb/500rb (500rb → 530.000 coin, bonus 30rb). Alur: pelanggan ajukan (status `pending`) → bayar tunai/QRIS di outlet → pegawai/owner konfirmasi → saldo masuk & `deposit_expires_at = hari ini + 3 bulan`. Transaksi dicatat `type='deposit'` supaya tidak menambah pendapatan. Coin hangus otomatis (fungsi `expire_deposits`) bila lewat masa berlaku. Layar: `/topup` (pelanggan), `/manage/topup` (owner via Setelan, pegawai via ikon coin di header).
- [x] **Kelola Promo (owner)**: Setelan → Pelanggan & Promosi → Promo & Voucher (`/manage/promo`): buat, ubah, aktif/nonaktif, hapus promo per outlet; langsung tampil di Home pelanggan.
- [x] **Nilai & Ulas**: di detail order berstatus `completed`, pelanggan beri bintang 1-5. Bintang 5 (ulasan pertama) → voucher **diskon 20% untuk order berikutnya** + tombol buka Google Maps review outlet. Bintang 1-2 → wajib isi kolom keluhan → jadi **notifikasi di Beranda owner** + daftar `/manage/pengaduan` (bisa ditandai Selesai).
- [x] **Voucher saat bayar**: `POST /orders/{id}/pay` menerima `voucher_id`; diskon voucher 20% lalu tambahan 10% bila bayar dengan coin; voucher ditandai terpakai.
- [x] **Riwayat Pesanan**: tab ke-4 di menu bawah pelanggan (`/(customer)/riwayat`) + layar detail order `/order-detail/[id]` (timeline status, rincian nota, total, tombol bayar). Kartu di "Pantau Ordermu" juga bisa diklik ke detail.
- [x] Tabel baru: `topups`, `reviews`, `vouchers`; kolom `customers.deposit_expires_at`. Dashboard menambah `pending_topups` & `complaints`.
- Teruji: backend 17/17 baru + regresi PASS (iteration_8.json), coin-expiry diverifikasi manual, seluruh flow frontend PASS.

## Update (2026-06, iterasi 12) — UI/UX Pelanggan & Alur Pegawai
### Pelanggan
- [x] Home: kartu hero peringkat dihapus; kini sapaan + **sorotan "Laundry siap diambil"** (makin urgent bila >2 hari), kartu **JW Coin** (tombol Isi Saldo), Promo, Pantau Ordermu (kartu bisa diklik → `/order-detail/[id]`), dan **Ranking Kamu** = 3 besar (nama lain disamarkan) + posisi pelanggan.
- [x] Tab Bayar: notifikasi "N nota sudah ditimbang", **section Kode Promo** (`GET /api/promos/validate`, dipakai saat bayar via `promo_code`), 2 opsi bayar (JW Coin -10% / QRIS-Cash), foto pakaian dari pegawai tampil di nota, keterangan tunai "Bayar tunai diawal atau setelah pakaian ditimbang".
- [x] Tab Pesan: tombol berubah jadi **"Pesan Sekarang"** setelah layanan dipilih.
- [x] Detail order: timeline, rincian nota + foto, info antar/jemput, tombol **Konfirmasi Laundry Sudah Diterima** (`POST /orders/{id}/confirm-receipt`), form Nilai & Ulas.
- [x] BUG FIX: klik order di "Pantau Ordermu" sempat error → `request_items`/`photos` kini selalu array dari backend.
### Pegawai (2 tab: Antrian, Antar Jemput)
- [x] **Antrian**: order antrian (hari ini WIB + semua yang masih aktif, param `queue=true`) dibagi 2 baris **⚡ Express** (atas) dan **Reguler**, masing-masing **FIFO** (`sort=fifo`). Kartu ringkas → klik untuk detail: ringkasan item, berat, SLA, **Konfirmasi Pembayaran** (Tunai/QRIS/JW Coin → Tandai Lunas) dan tombol lanjut status. Tab "Bayar"/verifikasi terpisah dihapus.
- [x] **Antar Jemput** (digabung dengan Permintaan): chip Semua/Permintaan/Jemput/Antar. Konfirmasi Dijemput/Diantar (`POST /orders/{id}/trip`) → tercatat di `work_logs` stage `trip` dan masuk **trip_kurir** pada gaji owner. Setelah dijemput muncul tombol **Timbang Pakaian & Foto**.
- [x] **Layar Timbang** `/timbang/[id]`: pilih layanan dari pricelist outlet, input berat/jumlah, toggle Regular/Express (harga ikut berubah), **unggah foto pakaian** (kamera/galeri, izin kontekstual) ke **Emergent Object Storage** (`POST /api/upload`, `GET /api/files/{path}`), lalu "Kirim Nota ke Pelanggan" (`POST /orders/{id}/weigh` → status `quoted`).
- [x] Zona waktu: semua perhitungan "hari ini" memakai Asia/Jakarta.
- Teruji: backend 20/20 PASS + regresi (iteration_9.json), frontend runtime PASS (bug klik order terverifikasi), konfirmasi pembayaran dari kartu antrian diverifikasi manual.
- Google review links: Depok/Kalimulya https://g.page/r/CUv3jO9Cz4aAEBM/review ; Jakarta/Pulomas https://g.page/r/CT1ETVEE3zn5EBM/review ; Bandung/Ujungberung https://g.page/r/CQUtr3hTOpEbEBM/review

## Update (2026-09, iterasi 13) — Struk WhatsApp & Kasbon Pegawai
- [x] **Struk WhatsApp**: dari detail kartu pesanan Owner/Pegawai dapat membuka WhatsApp pelanggan dengan struk siap kirim berisi kode nota, nama pelanggan, rincian layanan, total, pembayaran, dan status.
- [x] **Format nomor WA aman**: helper tunggal `src/whatsapp.ts` menormalkan format `08…`, `8…`, `+62…`, dan `62…` menjadi tautan `wa.me` yang valid.
- [x] **Kasbon Pegawai**: di tab Gaji Owner, setiap rincian pegawai memiliki tombol **Catat Kasbon** (nominal + catatan). Kasbon otomatis mengurangi **Total Diterima** pada periode gaji saat dicatat.
- [x] Backend: `GET/POST/DELETE /api/kasbon`, validasi nominal positif, filter outlet/periode, dan indeks query. `GET /api/payroll` dioptimalkan dari query per-pegawai menjadi agregasi batch agar tetap responsif saat jumlah pegawai bertambah.
- [x] Teruji: kasbon invalid (422), pengurangan payroll tepat nominal, cleanup data uji, UI modal kasbon dan CTA WhatsApp owner, serta isi/normalisasi tautan WhatsApp secara deterministik.

## Update (2026-09, iterasi 14) — Buat Order Pegawai & Pelanggan Baru
- [x] **Pelanggan Baru**: dari Buat Order Pegawai → Pilih Pelanggan → Pelanggan Baru, pegawai dapat mengisi nama, nomor WhatsApp, dan alamat. Pelanggan otomatis dipilih setelah tersimpan.
- [x] **Kontak perangkat**: nomor disimpan dalam format `+62` yang siap untuk WhatsApp. Setelah pelanggan sukses dibuat, aplikasi meminta izin kontak dan menambahkan kontak ke perangkat Android/iOS bila izin diberikan; web dan izin yang ditolak tetap aman tanpa menggagalkan penyimpanan pelanggan.
- [x] **Validasi pelanggan**: backend menolak nama/nomor tidak valid, mengkanonisasi `08…` / `8…` ke `+62…`, serta mencegah nomor pelanggan ganda lintas format.
- [x] **Layanan ringkas**: kartu layanan di Buat Order dikelompokkan dalam accordion kategori. Hanya kategori Kiloan terbuka awalnya; Add-on dan kategori lain dibuka saat diketuk.
- [x] **Minimum pesanan**: memilih layanan kiloan langsung mengisi minimum yang diatur owner; pengurangan dari minimum menghapus layanan sehingga tidak terbentuk kuantitas di bawah batas.
- [x] **Pengaturan owner**: setiap kartu pada Produk & Layanan dapat diketuk untuk mengubah kategori, harga reguler/express, durasi, dan minimum order; status aktif tetap bisa diubah langsung.
- [x] Teruji iterasi 11: backend 4/4 PASS, alur web Pegawai/Owner PASS, konfigurasi izin kontak serta fallback web PASS; seluruh data uji dibersihkan.

## Update (2026-09, iterasi 15) — Perbaikan Order Pegawai & Struk QRIS
- [x] **Simpan pelanggan baru**: nomor WhatsApp yang sudah terdaftar tidak lagi menghentikan proses; aplikasi mencari lintas format (`08…` / `+62…`) lalu otomatis memilih pelanggan lama. Pelanggan dengan nomor baru tetap tersimpan normal.
- [x] **Antrian Express**: pilihan Express kini dikirim dan disimpan sebagai `orders.express=true`, sehingga langsung muncul di queue **Express** hari ini. Order lama dengan label `(Express)` juga diperbaiki melalui migrasi aman.
- [x] **Transaksi Hari Ini**: kartu ringkasan pada dashboard Pegawai dapat diketuk untuk membuka daftar transaksi hari ini; setiap kartu dapat diketuk lagi menuju detail nota.
- [x] **Struk setelah QRIS**: tombol WhatsApp dihapus dari detail/antrian dan dipindahkan ke modal **Pembayaran QRIS Berhasil**, tepat setelah konfirmasi bayar, agar pegawai tidak lupa mengirim nota.
- [x] **Modal mobile web**: picker pelanggan dan QRIS distabilkan dengan area scroll/flex eksplisit, ukuran tombol pembayaran pasti, dan container non-collapsable. Uji ulang form pelanggan baru serta pilihan QRIS PASS.
- [x] Teruji iterasi 12: backend express/customer PASS; screenshot end-to-end menunjukkan simpan pelanggan, Express → QRIS → CTA struk, dan detail Transaksi Hari Ini. Semua data uji dibersihkan.

## Update (2026-09, iterasi 16) — Pembayaran Multi-Metode & Proses Laundry
- [x] **Struk semua pembayaran**: modal pengingat **Kirim Struk via WhatsApp** sekarang muncul setelah pembayaran Tunai, QRIS, E-Money, maupun Deposit berhasil, baik dari Buat Order maupun konfirmasi di antrian.
- [x] **Batal transaksi**: pada form pembayaran, tombol **Batal Transaksi** menutup form tanpa membuat order sehingga pegawai dapat membatalkan input sebelum nota tercipta.
- [x] **Timeline proses**: aksi tahap pada card antrian membuka halaman proses dengan urutan Diterima → Cuci → Pengering → Setrika → Packing → Siap Diambil. Setiap langkah hanya dapat dilanjutkan berurutan.
- [x] **Siap Diambil**: menyelesaikan packing otomatis memindahkan order ke status `ready` dan halaman daftar Siap Diambil. Card Siap Diambil di dashboard Pegawai juga membuka daftar tersebut; setiap order dapat dibuka ke detail nota.
- [x] **Modal layar kecil**: konten pembayaran/receipt kini bergulir dengan footer aksi yang tetap terjangkau; E-Money, Konfirmasi, dan Batal Transaksi diuji pada viewport ponsel PASS.
- [x] Teruji iterasi 13: backend 4/4 PASS untuk paid via cash/qris/emoney dan transisi ironing → packing → ready; screenshot manual timeline dan receipt E-Money PASS. Semua data uji dihapus.

## Update (2026-09, iterasi 17) — Penutupan Siap Diambil & Timbang Antar Jemput
- [x] **Antrian terpisah**: order dengan status **Siap Diambil** tidak lagi muncul di antrian kerja pegawai; order hanya hadir pada daftar Siap Diambil.
- [x] **Tutup saat serah-terima**: setiap card Siap Diambil memiliki tombol **Sudah Diambil**. Aksi ini segera menghilangkan card dari daftar, menyelesaikan order (`completed`), dan memperbarui ringkasan dashboard; rollback aman bila koneksi gagal.
- [x] **Timbang Antar Jemput**: permintaan jemput dapat langsung membuka layar timbang di lokasi, tanpa perlu menunggu konfirmasi jemput. Konfirmasi jemput tetap tersedia sebagai pencatatan perjalanan terpisah.
- [x] **Kartu layanan konsisten**: layar timbang memakai accordion kategori dan kartu layanan seperti Buat Order, menampilkan Reguler/Express, minimum pesanan, kuantitas otomatis pada batas minimum, serta tetap menyediakan foto Kamera/Galeri.
- [x] **Aturan owner terlindungi**: backend menolak layanan tidak aktif/lintas outlet, unit salah, dan kuantitas kilogram di bawah minimum pada Buat Order maupun Timbang.
- [x] Teruji iterasi 14: backend 4/4 PASS. Perbaikan UI pasca-tes memverifikasi tombol timbang muncul untuk permintaan pickup dan card Siap Diambil langsung hilang lalu status order menjadi `completed`; seluruh data uji dihapus.

## Update (2026-09, iterasi 18) — Laporan Owner, Kamera & Nota Pelanggan
- [x] **Laporan seluruh order**: tab Laporan → Transaksi Owner kini menyediakan periode **Semua** dan menampilkan hingga 500 order lintas status (permintaan, siap dibayar, proses, siap diambil, selesai, dan batal). Setiap card dapat diketuk untuk membuka detail nota.
- [x] **Foto kamera stabil**: Timbang memiliki kamera in-app berbasis `expo-camera` dengan izin, ganti sisi kamera, capture, pesan error jelas, dan konversi Base64 browser menjadi image URI yang dapat diunggah. Tombol Kamera dipindahkan tepat di bawah permintaan pelanggan agar selalu terjangkau.
- [x] **Nota langsung ke Bayar**: selesai timbang mengubah order menjadi **Siap Dibayar** dan otomatis muncul/refetch di Bayar pelanggan setiap 15 detik, lengkap dengan rincian serta foto pakaian. Langkah **Setujui Nota** telah dihapus; pelanggan langsung memilih metode lalu Bayar Sekarang.
- [x] **Antar Jemput informatif**: setiap card menampilkan tanggal/jam permintaan dan area card dapat diketuk untuk membuka detail order.
- [x] **Request idle**: request berstatus `requested` yang tidak ditimbang/terkonfirmasi selama lebih dari 14 hari otomatis dibatalkan dan hilang dari antrian aktif, dengan alasan pembatalan tersimpan untuk audit Owner.
- [x] Teruji iterasi 16: backend 4/4 PASS serta retest frontend PASS untuk tombol Kamera → modal izin/capture, detail kurir/tanggal, nota pelanggan bergambar tanpa persetujuan, dan laporan Owner. Semua order/pelanggan TEST_ dibersihkan.

## Update (2026-09, iterasi 19) — Optimistic Pegawai & Retensi Foto
- [x] Tahap laundry kini memakai optimistic UI + antrean AsyncStorage; sinkronisasi berjalan segera di belakang layar dan retry tiap 30 detik saat koneksi kembali.
- [x] Backend target tahap idempoten mencegah retry melompati status order.
- [x] Foto dicabut dari nota aplikasi tiga hari setelah unggah; penyimpanan managed object storage mempertahankan soft-retention internal karena delete fisik tidak tersedia.
- [x] Timeline memakai klik tahap berikutnya berurutan tanpa tombol bawah; tahap belum tersedia abu-abu dan arahan klik terlihat.
- [x] Express diberi card/badge **EXPRESS** merah. Card Dikerjakan menjadi informasi pasif.
- [x] Retest iterasi 17 PASS untuk queue retry, Express, timeline, idempotensi, dan retensi foto.

## Update (2026-09, iterasi 20) — Card Dashboard Pegawai Real-time
- [x] Klik tahap proses kini langsung memperbarui jumlah **Dikerjakan** dan **Siap Diambil** pada dashboard serta memasukkan order ke daftar Siap Diambil secara optimistis.
- [x] Tombol Sudah Diambil langsung menghapus card dan mengurangi hitungan; rollback mengembalikan card jika jaringan gagal.
- [x] Cache dan invalidasi dashboard dibatasi per outlet agar perubahan outlet lain tidak tercampur.
- [x] Retest iterasi 20 (4/4) dan iterasi 21 (2/2) PASS, termasuk timeline → ready, penutupan ready, rollback, dan scoping outlet.

## Update (2026-09, iterasi 23) — Sortir Responsif & Kasbon Mingguan
- [x] Sortir antrian Diterima/Cuci/Pengering/Setrika/Packing menyimpan daftar sebelumnya saat fetch dan melakukan prefetch tahap, sehingga tidak lagi blank/loading penuh saat filter diklik.
- [x] Kasbon dapat dicatat berkali-kali per pegawai dengan **Tanggal Kasbon**, nominal, dan catatan. Payroll memakai `kasbon_date`, sehingga hanya kasbon pada periode gaji yang sesuai yang dipotong.
- [x] Card **Dikerjakan** kini indikator pasif tanpa kotak/border dan tidak dapat diketuk; Transaksi Hari Ini serta Siap Diambil tetap card interaktif.
- [x] Perbaikan SQL payroll: work log memakai timestamp proses Asia/Jakarta, sementara kasbon memakai tanggal kasbon. Retest iterasi 23 PASS untuk payroll 200, multi-entry kasbon lintas periode, Gaji Owner, sortir, Antar Jemput, dan card dashboard.

## Update (2026-09, iterasi 24) — Akuntabilitas Tahap Produksi & Penyerahan Aman
- [x] **Petugas per tahap**: ketika pegawai menyelesaikan Cuci, Pengering, Setrika, atau Lipat & Packing, nama petugas dan waktu proses tersimpan pada `work_logs`. Detail timeline menampilkan **“Dikerjakan oleh [nama pegawai]”** pada tahap yang selesai.
- [x] **Payroll tahap produksi**: endpoint payroll kini mengagregasi `wash_kg`, `dry_kg`, `iron_kg`, `packing_kg`, dan `processed_kg` per pegawai. Layar Gaji Owner menampilkan rincian kiloan/pcs untuk tiap tahap; komponen bonus Cuci dan Setrika mempertahankan rumus upah yang berlaku.
- [x] **Penyerahan wajib lunas**: order siap ambil yang belum lunas menampilkan peringatan dan tombol terkunci. Backend juga menolak status `ready → completed` bila pembayaran belum `paid`, sehingga aturan aman walau ada retry/offline request.
- [x] **Riwayat kasbon**: kartu gaji menampilkan daftar kasbon bulan aktif dengan tanggal, catatan, dan nominal setiap entri.
- [x] **Penyempurnaan dashboard**: indikator Dikerjakan pasif dipusatkan; grafik trend menggunakan palet berbeda per outlet (Kalimulya ungu/biru, Pulomas teal/biru muda, Ujungberung oranye/emas) dan dimuat ulang stabil saat cabang berubah.
- [x] Teruji iterasi 24: backend 2/2 PASS untuk pelacakan tahap/payroll/kunci unpaid; screenshot Owner memverifikasi Gaji dan Pegawai memverifikasi Siap Diambil. Warna trend berubah terverifikasi saat Kalimulya → Pulomas.

## Update (2026-09, iterasi 25) — Bayar dari Siap Diambil & Bukti Kasbon Rapi
- [x] **Bayar Sekarang di Siap Diambil**: kartu ready yang belum lunas tetap terkunci untuk penyerahan, namun kini menyediakan kartu **Konfirmasi Pembayaran** inline dengan Tunai, QRIS, E-Money, dan JW Coin. Setelah pembayaran berhasil, tombol **Sudah Diambil** langsung aktif tanpa kembali ke antrian.
- [x] **Gaji ringkas untuk bukti**: detail Gaji Owner kembali menampilkan format utama—Gaji Pokok, tunjangan, kehadiran, Uang Makan, **Bonus Cuci**, **Bonus Setrika**, perjalanan, kasbon, dan Total Diterima—tanpa rincian tahap produksi yang panjang.
- [x] **Kalender kasbon**: tanggal kasbon tidak lagi diinput manual. Owner memilih hari dari kalender bulan ringkas, dengan tombol bulan sebelumnya/berikutnya, sehingga hasil perhitungan siap dijadikan screenshot bukti.
- [x] **Stabilitas Gaji**: query Gaji mengikuti OutletSwitcher dari sesi aktif (termasuk Semua Outlet) dan menunggu daftar outlet siap sebelum memuat, sehingga tidak menampilkan daftar pegawai kosong saat konteks outlet berubah.
- [x] Teruji iterasi 25: backend 3/3 PASS untuk lock unpaid → bayar → selesai dan penyimpanan tanggal kasbon; uji layar ponsel memverifikasi kartu Bayar Sekarang serta kalender memilih tanggal bulan berikutnya.

## Update (2026-09, iterasi 26–27) — Petugas Tahap, Kartu Cepat, dan Ringkasan Malam
- [x] **Petugas per tahap berbeda**: Cuci, Pengering, Setrika, serta Lipat & Packing mencatat pegawai yang sedang login pada saat tombol tahap ditekan. Satu order dapat memiliki petugas berbeda di setiap tahap; timeline menampilkan badge **Dikerjakan oleh [nama]** setelah sinkron ke server.
- [x] **Antrian ringkas & pembayaran tepat tempat**: kartu Antrian hanya menampilkan **Lunas** atau **Belum Lunas**. Kartu metode pembayaran tetap eksklusif di Siap Diambil sehingga pegawai baru dapat menyerahkan laundry setelah status lunas.
- [x] **Pembukaan kartu lebih cepat**: order Proses dipanaskan ke cache sebelum navigasi; dashboard Pegawai memprefetch daftar Siap Diambil dan Transaksi Hari Ini. Uji mobile membuka Proses dari kartu dalam 48–77 ms.
- [x] **Ringkasan otomatis pukul 21.00 WIB**: Dashboard Owner/Pegawai, Gaji, dan Kasbon mempertahankan cache sampai jadwal refresh 21.00 Asia/Jakarta untuk mengurangi loading. Transaksi order, pembayaran, serta tahap produksi tetap tersimpan langsung saat dilakukan.
- [x] **Indikator Dikerjakan**: angka proses dipindahkan menjadi pill kecil di bawah statistik utama agar lebih seimbang dan tidak mengganggu dua kartu aksi utama.
- [x] Login Owner dan Dashboard kini memulihkan sesi lebih cepat serta mempertahankan data terakhir saat konteks outlet berubah; screenshot KPI Owner PASS tanpa skeleton tertahan.

## Update (2026-09, iterasi 28) — Midtrans Snap Sandbox untuk Pelanggan
- [x] **Metode pelanggan Midtrans**: layar Bayar pelanggan menampilkan GoPay/QRIS sebagai pilihan utama serta Virtual Account BNI, BRI, CIMB Niaga, Mandiri, dan PermataBank. Pembayaran dibuka pada halaman Snap Midtrans; JW Coin tetap tersedia sebagai saldo internal.
- [x] **Keamanan transaksi**: `POST /api/orders/{id}/midtrans/snap` menghitung nominal ulang dari order di PostgreSQL, memakai metode aktif yang diizinkan, dan hanya menyimpan URL pembayaran dari backend. Server Key tidak pernah dikirim ke aplikasi, log, atau respons API.
- [x] **Webhook idempoten**: `POST /api/midtrans/webhook` memverifikasi SHA-512 signature, order ID, dan nominal. Hanya notifikasi Midtrans `settlement` atau `capture` valid yang mengubah order menjadi `paid` dan mencatat pendapatan tepat satu kali. Status `pending`, `expire`, `cancel`, dan `failure` disimpan untuk retry.
- [x] Environment backend memiliki placeholder kosong: `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_MERCHANT_ID`, dan `MIDTRANS_IS_PRODUCTION=false`.
- [x] **Verifikasi Sandbox teknis**: setelah Secret Sandbox diisi, Snap membuat URL `app.sandbox.midtrans.com` dan menyimpan status `pending`. Notifikasi `settlement` bertanda tangan valid berhasil diterima melalui webhook HTTPS publik dua kali tanpa menggandakan pendapatan. Semua data uji dibersihkan.
- [ ] **P1 simulasi pelanggan**: lakukan satu pembayaran lewat Midtrans Sandbox Simulator dari halaman Snap untuk mengonfirmasi kanal GoPay/QRIS atau VA yang aktif di dashboard.
- [x] Skema endpoint tersedia aman di `GET /api/openapi.json` melalui jalur publik untuk validasi integrasi, tanpa mengekspos kredensial.

## Update (2026-10, iterasi 29) — Status Pelanggan Konsisten Setelah Bayar
- [x] **Sesudah timbang**: pelanggan melihat **Siap Dibayar**, sedangkan permintaan yang belum ditimbang tetap menampilkan **Menunggu Ditimbang**.
- [x] **Sesudah pembayaran**: settlement Midtrans maupun JW Coin memindahkan nota dari `quoted` ke `received`, sehingga langsung masuk antrian produksi pegawai. Pelanggan melihat **Sedang Diproses** dan badge **Lunas** pada Pantau Ordermu, Riwayat, serta Detail Pesanan.
- [x] **Kartu Bayar otomatis tertutup**: layar Bayar memeriksa status Midtrans setiap 3 detik termasuk saat aplikasi/browser kembali fokus. Begitu webhook menandai lunas, rincian pembayaran tertutup dan nota hilang dari daftar tagihan.
- [x] Teruji lokal: timbang → Snap → webhook settlement menghasilkan `received/paid/Sedang Diproses`; uji layar pelanggan memverifikasi Pantau/Riwayat dan penutupan otomatis kartu. Data uji dibersihkan.
- [x] Retest Iterasi 29 PASS: backend 3/3 dan alur mobile memastikan badge Riwayat, polling settlement, penutupan kartu Bayar, serta idempotensi pendapatan berjalan sesuai kebutuhan.

## Update (2026-10, iterasi 30) — Stabilitas Login Expo Go Android
- [x] Cache Metro server dibersihkan dan Expo dimulai ulang untuk menghilangkan bundel Android lama.
- [x] Login/register tidak lagi memaksa navigasi sebelum konteks sesi React aktif. Halaman Login kini menunggu `session` dari AuthProvider, lalu mengarahkan ke dashboard sesuai peran—menghindari redirect kembali ke Login pada Android yang penyimpanan lokalnya lebih lambat.
- [x] Retest otomatis: login/logout Owner, Pegawai, dan Pelanggan lulus tanpa loop. Bundel Expo terbaru telah dibuat setelah cache Metro dibersihkan; menunggu konfirmasi akhir perangkat Android fisik.

## Update (2026-10, iterasi 31) — Root Auth Guard & Route Peran
- [x] Root `AuthGate` menahan Stack dan Splash sampai pemeriksaan session selesai. Tidak ada session berarti semua route—termasuk direct/deep link—dialihkan ke Login sebelum layar terlindungi dirender.
- [x] Validasi role pada root: pelanggan hanya Customer tabs; pegawai hanya Employee routes; owner hanya Owner/manage routes. Route **Buat Order** adalah route staf yang dapat dipakai Owner dan Pegawai, tetapi ditolak untuk pelanggan.
- [x] Logout menghapus session/version storage dan React Query cache sebelum guard mengarahkan kembali ke Login.
- [x] Retest Iterasi 31: fresh direct route, tiga role login/logout, serta role mismatch PASS. Regresi FAB Owner Buat Order terdeteksi dan diperbaiki; screenshot modal Buat Order PASS.
- [ ] Konfirmasi akhir perangkat Android melalui tunnel Expo Jadiwangi (`exp://wangi-dashboard.ngrok.io`).

## Update (2026-10, iterasi 32) — Expo Go Android SDK 58
- [x] Proyek dinaikkan dari Expo SDK 57 ke **SDK 58** melalui `expo install --fix`, menyelaraskan aplikasi dengan Expo Go Android SDK 58.
- [x] Expo Doctor 20/20 PASS. Manifest Android publik memverifikasi `exposdk:58.0.0` dan nama **Jadiwangi App**; bundle Android development berhasil dihasilkan melalui QR preview.
- [x] Pada host ARM64, `METRO_MAX_WORKERS=1` diterapkan agar Metro SDK 58 tidak gagal membuat Android bundle. Layanan Expo kembali dikelola supervisor dan bundle Android tervalidasi HTTP 200.
- [x] QR Expo Go Android telah dikonfirmasi pengguna dapat dibuka.
- [x] Route staf diselaraskan dengan dashboard: Owner/Pegawai dapat membuka **Buat Order**, **Transaksi Hari Ini**, dan **Konfirmasi Top-up**; pelanggan tetap tidak dapat masuk ke route staf/owner.

## Update (2026-11, iterasi 33) — Reset Awal & WhatsApp Tertunda
- [x] Atas persetujuan eksplisit Owner, seluruh data operasional dihapus: outlet, layanan, promo, pelanggan demo, pegawai demo, order, item, transaksi, pengeluaran, laporan, kehadiran, kasbon, top-up, review, voucher, dan work log.
- [x] Hanya tiga akun tersisa: Owner (`owner` / `owner123`), Pegawai (`pegawai` / `pegawai123`), dan Pelanggan (`pelanggan` / `pelanggan123`). Tidak ada data operasional yang tersisa setelah backend restart; seed demo terkunci.
- [ ] WhatsApp Business Cloud API untuk notifikasi status pesanan dan struk pembayaran: menunggu `META_PHONE_NUMBER_ID`, `META_ACCESS_TOKEN`, `META_APP_SECRET`, serta `META_VERIFY_TOKEN` dimasukkan melalui Secrets.

## Update (2026-11, iterasi 34) — WhatsApp Cloud API Aman
- [x] Secret Meta berhasil tervalidasi read-only, dan webhook tersedia di `GET/POST /api/whatsapp/webhook`. Callback memakai HMAC SHA-256 `X-Hub-Signature-256`; challenge memakai Verify Token.
- [x] Status timbang, perubahan tahap proses, pembayaran langsung, serta settlement Midtrans kini memasukkan event WhatsApp/struk ke antrean idempoten. Satu `order_id + event_key` hanya dapat menjadi satu pesan.
- [x] Antrean menggunakan klaim atomik, lease, retry transient, dan recovery worker setelah restart. Kegagalan Meta tidak dapat membatalkan order atau pembayaran. Nomor harus berformat Indonesia `62`.
- [x] Retest keamanan: signature salah ditolak, nested callback cacat ditolak 400, `delivered → read` progresif, dan query token webhook baru teredaksi dari access log. Tidak ada pesan WhatsApp nyata dikirim selama pengujian.
- [ ] **P0 sebelum aktivasi pesan nyata:** rotasi `META_VERIFY_TOKEN` melalui Secrets karena token lama sempat ada di log sebelum redaksi tersedia; buat dan tunggu approval template Meta bahasa `id`:
  - `jadiwangi_status_pesanan`: body `Halo {{1}}, pesanan {{2}} kini berstatus {{3}}.`
  - `jadiwangi_struk_pembayaran`: body `Halo {{1}}, pembayaran untuk pesanan {{2}} sebesar {{3}} melalui {{4}} telah kami terima.`

## Update (2026-11, iterasi 36) — Posting Closing Harian Pegawai
- [x] Dashboard Pegawai memiliki kartu **Posting Closing Hari Ini**. Pegawai yang belum ditugaskan ke outlet menerima dialog jelas untuk meminta Owner mengatur outlet; dialog memakai portal sehingga tampil benar di Android dan web.
- [x] Closing menyimpan snapshot server-side yang lengkap: pelanggan, nomor WhatsApp, layanan, order, berat, nominal, pembayaran, status, dan total per outlet/tanggal Asia Jakarta. Re-post memperbarui snapshot yang sama tanpa mengunci transaksi hari itu.
- [x] Snapshot PII dilindungi opaque session token Pegawai yang disimpan hanya dalam hash di database. Endpoint API hanya mengembalikan ringkasan total, tidak pernah payload pelanggan. Logout mencabut token server dan cache aplikasi.
- [x] Retest Iterasi 36 lulus 13/13; semua fixture, sesi, kehadiran, outlet, pelanggan, order, dan closing uji dibersihkan kembali ke kondisi reset nol data.
- [ ] **Backroom:** belum ada API penerimaan dari `backroom.jadiwangilaundry.com`; snapshot ditandai `pending_backroom` dan **belum dikirim keluar**. Untuk mengaktifkan pengiriman, dashboard harus menyediakan endpoint HTTPS dan token/HMAC server-to-server.

## Backlog (prioritized)
- P1: Filter tanggal pada Laporan (rentang custom), export/print laporan.
- P1: Saldo deposit pelanggan (pakai untuk bayar).
- P2: QRIS dinamis via gateway (Midtrans) menggantikan statis.
- P2: Notifikasi status order untuk pelanggan.
- P2: Sinkronisasi kontak perangkat ke akun cloud pelanggan (opsional).
- P2: Riwayat pengiriman nota WhatsApp per order (opsional).
- P2: Notifikasi otomatis ke pelanggan ketika order berpindah ke Siap Diambil (opsional).
- P2: Konfirmasi serah-terima menggunakan tanda tangan pelanggan (opsional).
- P2: Notifikasi push kepada pelanggan saat nota siap dibayar (opsional).
- P3: Dark mode.

## Notes
- Kredensial uji: `/app/memory/test_credentials.md`.
- shadow* RN Web deprecation warning — kosmetik, tidak memengaruhi fungsi.
