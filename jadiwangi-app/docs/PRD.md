# PRD Jadiwangi App — Owner / Operasional & Keuangan
**Revisi dokumen 2.0 | 25 Desember 2026 | Target APK 1.6.0 (27)**
Status: implementasi integrasi dan laporan tersedia di source serta migrasi Supabase sudah aktif; kandidat uji internal, bukan persetujuan go-live. Menggantikan spesifikasi 23 Desember 2026 yang masih menggunakan baseline lama.

## 1. Tujuan dan batas produk
Jadiwangi App adalah aplikasi khusus Owner untuk memantau bisnis, gaji, pengeluaran, COGS, serta mengelola POS. Jadiwangi POS adalah aplikasi terpisah untuk pegawai outlet. Keduanya berbagi Supabase PostgreSQL/Auth/Storage sebagai satu sumber data; tidak ada Emergent, Google Sheets, atau database bisnis duplikat. Android dan web iPhone tetap memakai akun dan data yang sama; APK ini hanya rilis Android internal. Pilot awal Pulomas; outlet lain aktif setelah data dan tarif dikonfirmasi.

## 2. Pengguna, akses & navigasi
Owner disahkan melalui Supabase Auth dan allowlist; pilih outlet aktif di Beranda. Seluruh laporan, gaji, pengeluaran dan pengelolaan POS mengikuti outlet terpilih. Pegawai tidak mendapat login Owner; Super Admin hanya berwenang dalam outlet yang ditugaskan, bukan payroll atau akses lintas outlet. Menu Beranda, Gaji, Laporan dan Setelan. Setelah login masuk Beranda. Tampilan Indonesia, rupiah, tanggal Asia/Jakarta, pink sebagai aksen, tanpa teks demo atau filter berulang; gunakan data aktual dengan state kosong yang jujur.

## 3. Beranda real-time dan pencatatan
- Kartu Pemasukan Hari Ini (pembayaran yang benar-benar diterima menurut tanggal pembayaran), Omzet Hari Ini (nilai order tercatat menurut tanggal order, termasuk belum lunas), Jumlah Order dan Sisa Petty Cash bersumber dari POS outlet aktif. Bukan input ulang. Label LIVE hanya ketika subscription dan pembacaan berhasil; reconnect/foreground dan polling cadangan 30 detik. Pembaruan kartu tidak mereset tampilan.
- Pencatatan manual hanya Pengeluaran. Hapus aksi +Pemasukan; data pemasukan historis lama tetap disimpan, bukan sumber pemasukan baru setelah POS aktif.
- Catat Pengeluaran dengan suara menjadi CTA utama. Parser Bahasa Indonesia mengenali deskripsi, total rupiah, dan tanggal; minta outlet bila tidak disebut atau belum dikonfirmasi, serta pilihan kategori jika ambigu. Simpan satu kali setelah informasi lengkap dan server mengakui. Dikte keyboard tersedia; dukungan mikrofon bergantung perangkat/konfigurasi, tidak mengklaim transkripsi cloud aktif tanpa konfigurasi. Input manual tetap tersedia. Jangan mengarang nominal, volume, outlet atau kategori.
- Sepuluh kategori tetap: Detergen; Pewangi; Plastik & Hanger; Dettol; Kertas Print; Air PAM; Listrik PLN; Wifi; Petty Cash; Kasbon. Tidak membuat kategori otomatis. Listrik → Listrik PLN, air PAM → Air PAM. Tidak ada pemilihan metode bayar untuk pengeluaran. Setelan memungkinkan revisi/edit/hapus transaksi manual dengan konfirmasi; koreksi order POS memakai aturan audit terpisah.

## 4. Modul Gaji
Profil dan tarif pegawai dapat dikelola di Setelan → Edit Pegawai. Slip per pegawai, outlet, bulan; komponen cuci kiloan, cuci satuan, setrika, komponen upah yang dikonfigurasi, potongan kasbon dan terlambat hadir. Gunakan gaji bersih, bukan kartu gaji kotor. Simpan slip historis dan tarif yang berlaku ketika dihitung. Grafik batang pink total gaji bersih seluruh pegawai per bulan, ketuk batang untuk rincian tiap pegawai; hanya grafik yang berubah, tidak pindah atau refresh halaman. Otomatisasi volume/kinerja POS ke slip bukan bagian kandidat ini: data volume COGS menggunakan slip gaji aktual.

## 5. Laporan: delapan kelompok
Ringkasan Tahunan menjadi highlight paling atas; tujuh seksi lain dapat expand/hide, satu terbuka pada satu waktu. Tahun dan bulan mengikuti pilihan periode; outlet tidak dipilih ulang. Nilai kosong bukan angka fiktif.
1. **Ringkasan Tahunan Real Time**: omzet, total pengeluaran, pendapatan bersih tercatat, pendapatan setelah dikurangi target sewa ruko tahunan. Nilai setelah target >0 hijau, ≤0 merah. Badge kecil n/12 di sudut kartu menghitung bulan historis/final lengkap; bulan berjalan tetap terakumulasi tetapi tidak dianggap lengkap sebelum syaratnya terpenuhi. Historis diakui sekali dan transaksi live dibaca aktual. Periode snapshot yang bertumpang tindih dengan detail POS ditandai untuk rekonsiliasi, bukan dijumlah dua kali. Pulomas memiliki 64 ringkasan historis Mei 2021–Agustus 2026; bulan kosong bisa ditambahkan melalui Setelan. Tidak mengisi data hilang dengan estimasi.
2. **Pengeluaran**: periode Hari ini/Kemarin/Bulan ini/Rentang tanggal inklusif, kalender interaktif, satu baris proporsional. Total dan rincian kategori tetap, proporsi terhadap omzet, detail bulanan bisa dibuka/tutup. Belanja aktual petty cash POS tampil terpisah dari alokasi.
3. **Gaji Pegawai**: gaji bersih per bulan, tren tahunan dan rincian pegawai pada grafik interaktif; status kelengkapan slip.
4. **COGS**: bulanan, nilai utama dan tombol Detail yang dapat disembunyikan. Pembilang = gaji bersih produksi tercatat + bahan laundry aktual + Listrik PLN + Air PAM dari pengeluaran sesuai aturan kode. Penyebut = max(total kg cuci, total kg setrika) + jumlah cuci satuan (1 pcs = 1 kg ekuivalen). Jangan menghitung kg dua kali. Detergen mengikuti pembelian aktual/siklus sampai pembelian berikutnya, dengan asumsi operasional sisa 1 jerigen saat pemesanan kembali; volume berasal dari slip gaji, tidak meminta input volume ulang. Bila data wajib tidak ada atau penyebut nol, tampilkan belum lengkap; jangan keluarkan angka perkiraan. Detail memperlihatkan komponen dan basis volume. COGS manajerial bukan laba akuntansi atau rekonsiliasi persediaan penuh.
5. **Laporan Keuangan**: dari POS, omzet menurut tanggal order, pemasukan menurut tanggal pembayaran, outstanding, tunai/QRIS yang terkonfirmasi, serta belanja petty cash yang benar-benar terjadi. Top-up bukan omzet maupun biaya baru; saldo dan penggunaan dipisah.
6. **Laporan Transaksi**: paginasi 25 record, order dibuat atau dibayar pada bulan terpilih, detail nota, layanan, ongkir, nilai dan status pembayaran/produksi. Tidak mengubah data melalui laporan.
7. **Laporan Produk**: top 10 layanan menurut banyaknya order unik, reguler/express dikelompokkan per layanan, kuantitas aktual kg/pcs/meter tetap dipisah. Bulan ini dan YoY terhadap bulan sama tahun lalu (MTD dibanding sampai hari yang sama); jika histori POS sebelumnya tidak ada tampilkan tidak tersedia, bukan nol/pertumbuhan palsu.
8. **Laporan Pelanggan**: top 10 berdasarkan jumlah pembayaran sah pada periode, kelompokkan nomor WA normalisasi dalam outlet, tampilkan nama dan nomor tersamarkan; perbandingan YoY dengan periode yang sama. Order belum lunas tidak masuk spend.

## 6. Setelan dan pengelolaan POS (Owner)
- Edit pegawai, data ringkasan bulanan kosong/historis, koreksi transaksi manual, informasi versi aplikasi kecil.
- Kelola POS: data order/pelanggan, layanan & tarif per outlet, koreksi bidang aman dan pembatalan order belum lunas dengan alasan/audit; review saldo petty cash, foto bukti, top-up dana, rincian closing hari ini dan histori; akun/role dan scope outlet. Owner dapat mengatur Super Admin dan pegawai dari akun yang sudah terdaftar; tidak berbagi password. Refund order lunas dan revisi kuantitas order berbayar belum tersedia; jangan gunakan cancel sebagai refund.
- Format nota WA teks dapat dikustom per outlet: nama/WA/alamat outlet, ketentuan, pesan siap diambil/antar, pesan penyelesaian, promo terpisah dan kanal pengaduan langsung Owner. Harga/status/order berasal dari server; identitas dan ketentuan nota dibekukan saat dibuat. Promo tidak dikaitkan dengan rating 5 bintang; permintaan review jujur terpisah. Nomor Owner dan setting bisnis disimpan privat di database, bukan GitHub. Promo draft nonaktif sampai dikonfigurasi.
- Closing berasal dari POS shared database. Closing ulang memperbarui snapshot tanpa membuat pemasukan kedua.

## 7. Database dan kontrak integrasi
| Entitas/skema | Fungsi |
|---|---|
| jw2_owner_access, jw2_outlets | allowlist Owner dan master outlet |
| jw2_profiles, jw2_payroll, jw2_archives, jw2_months | karyawan, slip, arsip, konfigurasi periode |
| jw2_ledger, jw2_monthly_summary | pengeluaran manual, histori pemasukan dan ringkasan impor/isi manual |
| jw2_detergent_stock, jw2_detergent_cycles | histori stok/siklus; jangan hapus |
| jwpos_service_catalog | katalog dan tarif outlet aktual |
| jwpos_shared.members, settings, orders | role/outlet, template, snapshot item/order dan pembayaran |
| jwpos_shared.funds, expenses, closings, audit | top-up, belanja bukti foto, snapshot closing, koreksi |
| public.jwpos_owner_updates | revision pulse metadata saja, publikasi Realtime dengan RLS Owner |
| RPC jwpos_owner_today, jwpos_owner_report, jwpos_admin, jwpos_sync, jwpos_expired_photos | agregasi/command terautentikasi dan scope server |
| Storage jwpos-shared-evidence; Edge Function pos-shared-purge | bukti privat; dua bulan kalender; metadata bertahan |
Migrasi bersama aktual ada di folder jadiwangi-pos/supabase/integration: shared v1, admin v2, realtime v3, reports v4. Migrasi staging lama POS bukan runtime ini. RLS/validasi role, outlet dan idempotency di server; tidak ada akses langsung tabel privat untuk client. Gunakan ID stabil, IDR, tanggal bisnis WIB, snapshot historis. Top-up petty cash adalah alokasi, belanja aktual hanya dihitung sekali; sejak bulan POS petty aktif, belanja aktual menggantikan kategori alokasi manual pada ringkasan. Kasbon tidak dihitung lagi jika telah memengaruhi gaji bersih; target sewa dipisahkan. Hindari penggabungan snapshot historis dan transaksi rinci dalam bulan sama. Data rahasia, password, token server, nomor pelanggan tidak masuk GitHub.

## 8. Acceptance criteria dan batas siap rilis
- Auth Owner benar, pegawai/anon ditolak laporan keuangan/gaji, outlet lain tidak terbaca. Update order/expense/payroll memicu refresh agregat tanpa mereset accordion. Retry tidak menduplikasi transaksi; data historis tidak berubah.
- Live report angka cocok dengan sumber orders paid/created, petty dan slip; pengujian overlap historis, badge 8/12 untuk 8 bulan complete, paging, YoY unavailable, grafik dan filter per outlet. Contoh tes synthetic tidak menjadi data produksi.
- Pengujian terakhir: 82 unit Owner, 28 unit POS dan 2 suite integrasi database shared (112 pengujian/suite dilaporkan lulus); typecheck, web replay terisolasi, production read-only RPC. Native Android UAT masih diperlukan; jangan menjamin fitur berdasarkan screenshot.
- Target pilot: pemasukan/omzet/closing cocok 100% dengan nota dan bukti kas, nol duplikasi, pegawai tak melihat data gaji, tidak ada angka estimasi. Target respons layar ≤3 detik pada jaringan outlet stabil; pengukuran fisik belum dilakukan. Backup/restore dan rekonsiliasi saldo awal perlu verifikasi.
- Batas kandidat: QRIS Midtrans live belum diaktifkan; actual POS masih belum memiliki transaksi; akun pegawai dan data outlet selain Pulomas belum disiapkan. Uji Android dengan akun yang benar, tunai/tertunda, WA terpasang, foto petty, closing silang aplikasi dan realtime; tidak memakai transaksi dummy pada database produksi. Rilis internal bukan publikasi Play Store. Web iPhone tidak berubah dengan APK.

## 9. Sumber dan version control
Repo beruangmuda/Jadiwangi; branch codex/supabase-dashboard-v120, folder jadiwangi-app. Baseline fitur terakhir sebelum dokumentasi/release 88077b2bbca6d579f400671c02458a0f7cf67b34. Komponen GroupedReports, liveReports, BusinessOverview, ExpenseReportScreen, PosOwnerPanel, supabase, App; tes tests/liveReports.test.ts. PRD POS pendamping: jadiwangi-pos/docs/PRD.md pada branch codex/pos-v010-staging; docs/shared-integration.md di POS berisi konfigurasi teknis aktual.
