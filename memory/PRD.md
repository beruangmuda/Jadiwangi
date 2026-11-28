# PRD — Dashboard Analisa Pelanggan Jadiwangi

## Pernyataan Masalah Asli
Ak ingin membuat dashboard untuk analisa pelanggan di jadiwangi. masuknya dari tombol "login pengelola" di jadiwangilaundry.com. Ak ingin 1 fitur dulu yaitu dapat melihat pelanggan yang sudah lama tidak kembali, kemudian dapat di sortir 10 teratas dan ada tombol klik untuk draft Whatsapp blast whatsapp.

## Keputusan Arsitektur
- React untuk portal, login, dashboard, dan draft WhatsApp; FastAPI untuk autentikasi, impor, analisis, dan penyimpanan; MongoDB menyimpan satu set data transaksi pengelola.
- Login memakai sesi JWT dan satu akun pengelola berbasis email/kata sandi.
- File CSV/XLS/XLSX diproses di backend, dikelompokkan menurut pelanggan, dan diurutkan berdasarkan hari sejak transaksi terakhir.
- WhatsApp dibuka melalui tautan WhatsApp Web dengan pesan personal siap kirim; pengiriman tidak dilakukan otomatis.

## Persona Pengguna
- Pemilik/pengelola operasional Jadiwangi Laundry yang ingin mengaktifkan kembali pelanggan lama secara cepat.

## Kebutuhan Inti (Statis)
- Login pengelola dengan email dan kata sandi.
- Unggah riwayat transaksi dalam CSV atau Excel.
- Menemukan dan menampilkan maksimal 10 pelanggan yang tidak kembali, dengan ambang hari yang dapat diubah.
- Menyediakan draft WhatsApp personal dan membuka WhatsApp Web per pelanggan.

## Yang Telah Diimplementasikan — 27 September 2026
- Portal masuk dengan tombol Login Pengelola dan identitas visual Jadiwangi.
- Login terlindungi, dashboard KPI, data contoh, impor CSV/XLS/XLSX, serta pemetaan kolom transaksi umum.
- Tabel 10 pelanggan dormant, filter 15–120 hari, status kontak, dan nilai pelanggan.
- Modal dengan tiga template WhatsApp, pratinjau pesan, salin pesan, dan buka WhatsApp Web.
- Pengujian alur portal, login, tabel, filter, draft WhatsApp, serta impor CSV berhasil. Variasi header Nomor HP/WhatsApp telah didukung.

## Pembaruan — 16 Oktober 2026
- Header portal dashboard kini menggunakan logo Jadiwangi Laundry dengan label identitas “Backroom”.
- Tombol login duplikat pada header dihapus; akses login kini hanya tersedia melalui CTA utama portal.
- Label “Backroom” diperkuat dengan bobot huruf dan gaya huruf kapital.
- Logo pada header portal dihapus sesuai arahan; header kini hanya menampilkan identitas “Backroom”.
- Logo overlay pada halaman login dihapus; visual foto laundry dan alur login tetap dipertahankan.
- Analisa pelanggan kini menampilkan nilai pelanggan sebagai akumulasi nominal transaksi, kebiasaan hari/jam dominan, dan saran promo berbasis nilai, layanan favorit, serta masa tidak kembali.
- Setelah Draft WA dibuka, pelanggan masuk jeda follow-up selama 7 hari; tombol Draft WA otomatis kembali setelah masa jeda berakhir.
- Pengujian backend dan frontend untuk agregasi nilai, kebiasaan transaksi, promo, serta jeda follow-up telah lulus.
- Form login pengelola kini menyatu dengan halaman portal utama; rute lama `/login` mengarah kembali ke portal agar tidak ada halaman login terpisah.
- Pengaturan akun memungkinkan pengelola mengubah email dan kata sandi dari dashboard, serta mengirim tautan reset kata sandi satu kali berlaku selama 30 menit melalui email.
- Draft WhatsApp diperbarui dengan gaya bahasa yang lebih santai, hangat, dan conversational.
- Pengujian keamanan akun, reset password, login satu halaman, dan draft WhatsApp santai lulus 100% pada backend maupun frontend.
- Unggahan CSV/XLS/XLSX kini membangun database pelanggan gabungan: pelanggan baru ditambahkan, sedangkan nomor WhatsApp yang sama hanya diperbarui apabila transaksi baru lebih terkini.
- Analisa pelanggan kini menampilkan outlet transaksi. Kolom yang didukung saat impor: Outlet, Cabang, atau Lokasi.
- Pengujian aturan gabungan file, tanggal ISO/timestamp, outlet, serta pemulihan data contoh lulus 24/24 tes.
- Login mendukung email pengelola utama dan email admin lama sebagai kompatibilitas, keduanya memakai satu kata sandi aktif dan sesi akun yang sama.
- Perbaikan login telah diverifikasi pada backend serta portal browser: 100% pengujian akses lulus.
- Dependensi frontend diselaraskan: React dan React DOM menggunakan 18.3.1, sedangkan date-fns menggunakan 3.6.0.
- Jadiwangi App dapat mengirim transaksi JSON langsung ke dashboard memakai endpoint terlindungi dan API key yang dibuat oleh pengelola dari tombol “Hubungkan Jadiwangi App”.
- Panel pertumbuhan kini memantau pelanggan baru/kembali, transaksi, dan omzet untuk periode harian, mingguan, bulanan, tahunan, serta YTD.
- Grafik churn 12 bulan ditambahkan. Churn dihitung dari pelanggan aktif bulan lalu yang tidak kembali bulan ini; bulan tanpa basis pelanggan ditampilkan sebagai jeda data, bukan 0%.
- Pengujian akhir churn, tren naik/turun, state kosong, desktop, dan mobile lulus 100%.
- Area unggah kini menjelaskan bahwa setiap file membangun riwayat pelanggan bulanan berkelanjutan untuk perbandingan year-on-year yang akurat.
- Pada 28 November 2026, seluruh data operasional pelanggan, unggahan, transaksi pertumbuhan, churn, dan tautan reset dihapus atas persetujuan pengelola. Akun pengelola serta konfigurasi koneksi Jadiwangi App dipertahankan.
- Dashboard tidak lagi menanam data contoh secara otomatis saat database kosong.

## Backlog Prioritas
### P0
- Hubungkan tombol Login Pengelola ini ke situs produksi jadiwangilaundry.com saat kode situs tersebut tersedia.
### P1
- Tambahkan pilihan outlet dan filter periode transaksi.
- Tambahkan log kampanye dan hasil respons pelanggan.
### P2
- Otomatisasi penjadwalan reminder winback dengan persetujuan pelanggan.
- Tambahkan ringkasan grafik retensi per outlet.

## Next Tasks
- Ganti kredensial awal pengelola sebelum digunakan tim operasional.
- Unggah file transaksi asli dan validasi pemetaan kolom pada data operasional.

## 2026-11-28 — Fix upload Excel ekspor POS
- Root cause: paket `openpyxl` belum terpasang (file .xlsx gagal dibaca) + format laporan (header di baris ke-7, outlet di metadata).
- Fix: install openpyxl/xlrd, deteksi baris header otomatis (`locate_table`), alias kolom Customer/Hp/Tgl Dibuat/Tagihan/Nama Layanan, outlet dari "Nama Outlet:", nilai numerik tidak dirusak, nomor "+62 08…" dinormalisasi.
- File "Export Transaksi Januari 2026.xlsx" berhasil diimpor: 97 pelanggan, outlet Jadiwangi Pulomas.

## 2026-11-28 — Ringkasan Hasil Upload
- Upload menyimpan `upload_history` (maks 12): pelanggan baru, diperbarui, dilewati (data lebih lama), baris tidak valid.
- UI: kartu "Hasil unggahan terakhir" + daftar 5 unggahan sebelumnya; toast berisi ringkasan.
- Fix: tandai follow-up tidak lagi mereset jumlah file; save_customers pakai replace_one upsert (tanpa delete).
