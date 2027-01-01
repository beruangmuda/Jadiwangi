# Jadiwangi App — Owner v1.6.2

**Dokumentasi terkini (26 Desember 2026): [PRD v2.9](docs/PRD.md)**. Profil EAS preview menghasilkan APK internal Owner.

Catatan versi di bawah adalah histori pengembangan, bukan konfigurasi runtime terkini. PRD v2.9 mengesampingkan instruksi lama yang bertentangan.

# Jadiwangi Laundry 1.2.0 — Codex upgrade (Owner pilot)

Mobile Expo Android/iOS dan web. Baseline: branch `jadiwangi-app`, sebelumnya versi 1.1.1. **Tidak terhubung ke Emergent.** Database aplikasi: Supabase PostgreSQL saja. Ini branch pengembangan, bukan deployment produksi.

## Fitur
- Beranda keuangan harian: pemasukan/pengeluaran, arus kas bersih, aktivitas, input nominal/kategori/metode/catatan; rupiah dan hari bisnis WIB.
- Pilih outlet, buat outlet, login Owner via Supabase Auth. Tampilan menampilkan demo yang jelas sebelum data asli terhubung; demo hanya di memori, tidak dikirim.
- Modul gaji, profil karyawan, komponen tarif, arsip dan laporan 12 bulan masih tersedia. Form gaji dan laporan tidak kehilangan fungsi perhitungan.
- Cache data per outlet dalam memori, navigasi tidak meminta database ulang; refresh manual, status data dan error jelas. Transaksi tidak ditandai berhasil sampai server mengakui.

## Setup staging (jangan mengubah database produksi)
1. Gunakan proyek Supabase baru/dedicated untuk Codex. Jangan jalankan SQL pada proyek Emergent lama. Terapkan `supabase/migrations/202612230001_owner_finance.sql` hanya setelah review. Tabel berawalan `jw2_`; RLS menolak anon dan membatasi setiap row ke user Owner terautentikasi. Akun antar-owner tidak berbagi data.
2. Buat akun Owner di Supabase Auth. Di menu Setelan, masukkan URL proyek dan **publishable/anon key** (bukan secret atau service role), email, password. Kata sandi tidak dipersist; token native melalui SecureStore, web hanya dalam sesi memori.
3. Buat outlet pilot. Gunakan mode demo bila belum ada proyek. Jangan isi nama pelanggan asli pada demo.
4. Mulai dari database Supabase yang kosong, buat outlet dan profil karyawan secara manual. Tidak ada impor data historis, konektor spreadsheet, atau migrasi otomatis.
5. Uji RLS dua akun, input transaksi duplikat, gagal jaringan, retry, perhitungan gaji, isolasi outlet dan pemulihan backup sebelum pilot. Belum ada portal pegawai/pelanggan, closing, voice input, gateway, atau pengiriman WA. Catatan transaksi adalah arus kas, bukan laba akuntansi. Konfirmasi transaksi masih memerlukan koneksi; pending draft hanya sesi memori. Data ledger append-only pada pilot, koreksi/reversal perlu ditambahkan sebelum live. Pelaporan besar perlu pagination, saat batas 1.000 terdeteksi aplikasi berhenti daripada melaporkan total parsial.

## Development
```sh
npm ci
npm run typecheck
npm run test:unit
npx expo export --platform web
```
Native build dan Supabase live UAT belum dijalankan. Demo tidak mengakses database. Jangan commit credentials, .env, data export, atau data pribadi.

## 1.3.0 — Pencatatan pengeluaran lewat suara
- **Beranda → Catat pengeluaran dengan suara.** Ucapkan "beli deterjen empat puluh lima ribu bayar tunai". Parser lokal bahasa Indonesia membaca nominal, keperluan, kategori, metode pembayaran, dan tanggal; outlet wajib disebutkan atau dikonfirmasi di setiap transaksi (sejak v1.3.2). Bila informasi tidak lengkap/ambigu, percakapan menanyakan satu hal dan menunggu jawaban. Setelah lengkap, simpan otomatis menggunakan ID idempoten, tampilkan konfirmasi hanya setelah server mengakui.
- Percakapan menolak pembatalan, jumlah ambigu, harga satuan tanpa total, transaksi belum dibayar dan outlet yang tidak cocok. Tanggal default hari ini WIB, "kemarin", tanggal lengkap didukung; transaksi yang bukan hari ini tidak dihitung sebagai arus kas hari ini.
- Demo/Expo Go tanpa konfigurasi: tekan mikrofon keyboard perangkat, dikte kalimat, tekan Kirim ucapan. Contoh dan jawaban disimulasikan secara lokal, tanpa mengirim audio atau menyambung database. Teks pertanyaan dapat dibacakan melalui expo-speech. Untuk mikrofon langsung dalam aplikasi, setup layanan di bawah.
- Mikrofon langsung: Expo Audio meminta izin hanya saat pengguna menekan Mulai bicara. Setelah berhenti (maksimal sekitar 29 detik), kirim satu klip ke Supabase Edge Function yang berotorisasi; hapus berkas cache lokal setelah diproses. Edge Function tidak menyimpan audio, tidak menulis transaksi, hanya meneruskan audio ke OpenAI untuk transkripsi. Jangan mengirim rekaman produksi sebelum Owner menyetujui penyedia dan setup/batas penggunaan.
- Setup staging (belum dideploy): deploy `transcribe-expense` pada proyek Codex yang sama, set `OPENAI_API_KEY` dan `VOICE_ALLOWED_USER_IDS` melalui Supabase secrets (ID akun Owner yang berhak; jangan commit). Function menjalankan verifikasi Bearer via Auth dan allowlist walau gateway pre-check disabled; tolak request tanpa auth, terlalu besar dan media tak didukung. API key hanya server. Model `gpt-transcribe`, bahasa id. Perlu uji fisik, izin mikrofon, transkripsi nyata, timeout, refund/correction, quota dan abuse limit sebelum production. Rujukan: https://developers.openai.com/api/docs/guides/speech-to-text dan https://supabase.com/docs/guides/functions/auth.
- Metode input suara tidak menggantikan koreksi keuangan; catatan belum terkonfirmasi tetap berupa draft dengan retry pada ID yang sama. Jangan memakai ucapan asli yang memuat data pribadi dalam demo publik.

## 1.3.1 — Ucapan pengeluaran harian
- Mendukung nominal tanpa awalan Rp atau satuan rupiah (misalnya 50.000). Shopee adalah kanal pembelian, bukan metode pembayaran; aplikasi akan menanyakan metode bila belum disebutkan.
- Petty cash langsung dicatat sebagai pengeluaran sesuai keputusan Owner. Jangan catat kembali belanja dari alokasi tersebut sebagai pengeluaran yang sama; simpan rincian terpisah jika diperlukan. Kebersihan masuk kategori Operasional.
- Jika metode pembayaran belum jelas, aplikasi menunggu jawaban; kata petty cash saja tidak otomatis berarti tunai.

## 1.3.2 — Outlet wajib dalam pencatatan suara
- Setiap transaksi suara dimulai tanpa outlet; aplikasi meminta outlet bila tidak disebutkan, termasuk ketika hanya ada satu outlet. Tidak ada default outlet.
- Pilih atau sebutkan outlet yang terdaftar. Jika ambigu/keliru, aplikasi menunggu jawaban. Konfirmasi transaksi menampilkan nama outlet; penyimpanan dan retry memakai ID outlet yang sama.
- Demo memisahkan transaksi pada tiga outlet contoh. Supabase tetap menjadi satu-satunya database untuk produksi.

## 1.4.0 — Laporan pengeluaran
- Menu Laporan membuka Pengeluaran secara default; tab Gaji & omzet tetap tersedia.
- Filter hari ini/bulan, pilih semua outlet atau satu outlet. Total, kategori terbesar, rata-rata, rincian per outlet/kategori dan daftar transaksi merujuk periode yang sama.
- Data historis produksi dibaca langsung dari Supabase dengan filter Owner, outlet, jenis expense dan tanggal; pagination memvalidasi kelengkapan. Tidak memakai data Google Sheets. Demo memakai angka ilustrasi, terpisah per outlet.

## 1.4.1 — Filter periode laporan
- Pilih Bulan ini, Kemarin, Hari ini atau Rentang tanggal mulai–sampai. Navigasi bulan sebelumnya tetap tersedia. Rentang tanggal mencakup kedua tanggal, memakai kalender WIB, memvalidasi tanggal dan urutan, serta disaring pada semua ringkasan, kategori, outlet dan rincian transaksi.

## 1.4.2 — Kalender rentang tanggal dan filter metode bayar
- Tanggal mulai/sampai dipilih pada kalender dengan animasi modal native (dihilangkan jika reduced motion aktif); tanggal di luar batas tidak dapat dipilih. Terapkan periode setelah kedua tanggal dipilih.
- Filter semua metode, Tunai, Transfer, QRIS, atau Lainnya. Total, grafik, outlet, kategori dan rincian langsung dihitung dari subset yang sama. Demo menyertakan beberapa metode bayar ilustrasi.

## 1.4.3 — Dropdown outlet dan metode pembayaran
- Pilihan Outlet aktif di Beranda dan filter Outlet serta Metode pembayaran di Laporan menggunakan dropdown ringkas, menampilkan nilai terpilih dan daftar pilihan hanya ketika dibuka.
- Filter laporan tetap menghitung ulang sesuai outlet/metode; pergantian outlet aktif tetap menggunakan alur cache dan terkunci selama simpan atau pencatatan suara. Dropdown memakai komponen Expo Go/web yang sudah tersedia tanpa dependensi tambahan.

## 1.4.4 — Koneksi Supabase Jadiwangi Operations
- Konfigurasi publik project baru Singapore sudah diisi pada Setelan. Tidak ada secret/service_role key, email, atau password Owner di repositori.
- Login membutuhkan akun Auth dan daftar izin pada jw2_owner_access. Admin harus menambahkan UUID pengguna Owner terverifikasi lewat dashboard/SQL (jangan seed UUID atau email di migration).
- Terapkan kedua migration hanya pada project baru. Database lama dan Google Sheets tidak terhubung. Demo Expo Snack wajib menonaktifkan adapter Supabase dan mengganti projectConfig dengan nilai kosong agar tidak terhubung ke database asli.

## 1.4.5 — Pilot database asli
- Build dengan konfigurasi project asli membuka login Owner tanpa mode demo atau pilihan database lain; sesi lama yang mengarah ke project berbeda tidak digunakan. Jika belum ada outlet, Owner membuat outlet melalui Setelan.
- Mikrofon keyboard/dikte tetap bisa digunakan. Audio dalam aplikasi belum dikirim ke OpenAI sampai layanan transkripsi diaktifkan dengan izin Owner.
- Preview publik wajib mengganti projectConfig dengan endpoint/token kosong dan transcriptionEnabled=false serta menonaktifkan adapter Supabase. Jangan memasukkan data nyata atau password ke preview publik.

## 1.4.6 — Potongan keterlambatan & pengelolaan pegawai
- Isi potongan terlambat hadir dalam rupiah per pegawai/per bulan. Gaji bersih = gaji kotor - kasbon - potongan terlambat. Laporan menggunakan rumus yang sama; catatan lama tanpa kolom ini dianggap nol.
- Slip yang sudah disimpan dimuat kembali berdasarkan pegawai/outlet/periode, termasuk tarif saat slip dibuat. Tidak ada migration database karena data gaji disimpan dalam JSONB dengan akses Owner yang sama.
- Login sukses langsung ke Beranda, termasuk jika belum ada outlet (tombol pengaturan outlet tersedia). Edit profil pegawai dari Setelan; nama identitas slip tetap dilindungi, jabatan/komponen/tarif dapat diperbarui.
- Web App: jalankan export web lalu `node scripts/prepare-web.cjs` untuk ikon dan metadata Home Screen iPhone.

## 1.4.7 — Ringkasan usaha, estimasi COGS, dan tren gaji
- Laporan Gaji & omzet membaca seluruh transaksi untuk bulan/outlet yang dipilih, dengan pagination dan count yang divalidasi. Omzet manual mengesampingkan total pemasukan tercatat sehingga tidak dihitung dua kali. Biaya gaji = gaji kotor dikurangi potongan keterlambatan; kasbon pembayaran di muka, gaji bersih tetap ditampilkan terpisah. Pengeluaran terkait gaji/kasbon dipisahkan untuk menghindari penghitungan ganda dengan slip.
- Kategori baru: air PAM, listrik, WiFi, sewa, tabungan sewa, pembayaran gaji/kasbon. Kategori lama tetap kompatibel; tagihan utilitas yang tidak dapat dipisahkan tampil gabungan. Setiap biaya ditampilkan sebagai nominal dan persentase omzet.
- Input volume cucian aktual, sewa tahunan, porsi gaji serta utilitas produksi per outlet/per bulan. Cadangan sewa = terbesar dari target sewa tahunan/12 atau tabungan tercatat, terpisah dari biaya operasional. Estimasi COGS = pembelian bahan + biaya gaji produksi + utilitas produksi; per kg jika volume aktual tersedia, belum termasuk rekonsiliasi persediaan/depresiasi.
- Dropdown pegawai dan tren per bulan, nominal/persentase perubahan dibanding bulan sebelumnya; data yang belum tersedia tidak dianggap nol.
- Migration monthly_business_reporting menambah empat kolom nullable pada jw2_months, tanpa mengubah data existing, akun atau RLS.

## 1.4.8 — COGS terhubung langsung ke volume penggajian
- Cuci kiloan tetap dihitung dari kg dan tarif lama. Cuci satuan adalah jumlah pcs bulat dengan tarif per pcs yang diatur pada profil pegawai (Rp0 sampai Owner mengisi tarif). Slip dan laporan gaji mempertahankan data lama; upah satuan terpisah masuk gaji kotor/bersih.
- COGS/kg otomatis menggunakan nilai terbesar antara total kg cuci kiloan seluruh slip dan total kg setrika seluruh slip di outlet/bulan tersebut, bukan penjumlahan kedua proses. Tidak perlu lagi mengisi kg manual. Cuci satuan ditampilkan terpisah; biaya bersama belum dipisah per jenis layanan. Slip historis tanpa detail volume ditandai tidak lengkap.
- Bahan laundry adalah jumlah pengeluaran pembelian sebenarnya pada outlet/bulan tersebut. Rincian tanggal, catatan, dan nominal setiap pembelian bisa dibuka langsung dari COGS. Tidak mengubah data pengeluaran atau harga sebelumnya. Database JSONB dan schema v1.4.7 tetap kompatibel.

## 1.4.9 — COGS biaya aktual otomatis
- Estimasi COGS = total biaya gaji pegawai (gaji kotor setelah potongan terlambat, kasbon tidak dikurangkan sebagai biaya) + pembelian bahan laundry aktual + listrik/PAM aktual. Semua berasal dari outlet/bulan yang dipilih; tidak ada input persentase biaya produksi. COGS/kg tetap dibagi kg terbesar antara cuci kiloan dan setrika.
- Kolom persentase lama pada database dipertahankan untuk kompatibilitas tetapi tidak digunakan lagi. Input omzet dan saving sewa tetap tersedia; data asli tidak berubah.

## 1.5.0 — Siklus pembelian detergen dan kg ekuivalen
- Detergen dicatat bersama jumlah jerigen, nominal, tanggal dan outlet, melalui suara maupun form. Jika jumlah jerigen belum disebut, asisten meminta informasi; pengguna dapat menjawab tidak tahu. Jumlah dicatat di catatan transaksi tanpa migration baru. Pembelian tanggal yang sama digabung; pembelian berikutnya menutup siklus sebelumnya.
- Asumsi: order dilakukan pada reorder point 1 jerigen dan barang masuk pada tanggal pembelian; pada siklus normal, jumlah yang terpakai sama dengan jumlah yang dibeli. Volume tiap slip bulanan diprorata terhadap hari dalam siklus (tanggal awal inklusif, tanggal pembelian berikutnya eksklusif), kg terbesar dari cuci/setrika ditambah pcs (1 pcs = 1 kg ekuivalen). Biaya per kg ekuivalen = nominal khusus detergen dibagi volume tersebut. Pembelian campuran atau volume yang tidak tersedia tidak menghasilkan biaya siklus palsu.
- COGS keseluruhan dibagi kg ekuivalen. Jika siklus tertutup mencakup semua hari bulan dan volume tersedia, biaya detergen terpakai diprorata berdasarkan kg ekuivalen dan menggantikan (bukan menambah) pembelian detergen pada COGS. Jika belum lengkap, tampilkan COGS sementara berdasarkan pengeluaran aktual; laporan arus kas tetap memakai pembayaran aktual.

- Reorder point 1 jerigen. Gunakan konsumsi historis per hari (maksimal 3 siklus tertutup) untuk memperkirakan sisa stok dan tanggal reorder; bukan stok fisik dan tidak memesan otomatis.

## 1.5.1 — Angka aktual, tanpa proyeksi
- ROP tetap 1 jerigen, berdasarkan hitungan stok fisik Owner bertanggal. Pembelian baru membatalkan konfirmasi stok lama; tidak ada prediksi stok/tanggal order. Konfirmasi ulang stok dari laporan atau pintasan Beranda.
- Pembelian detergen berikutnya membuka formulir volume aktual untuk siklus sebelumnya. Bila seluruh bulan berada di dalam siklus dan slip telah ditandai lengkap, kg cuci, kg setrika, dan pcs yang tersedia diisi otomatis. Hanya bidang/rentang yang belum tersedia diminta; tidak ada prorata berdasarkan hari atau menganggap pcs kosong sebagai nol. Simpan sisa fisik sebelum order. Data yang belum lengkap tidak menghasilkan biaya/kg.
- Biaya pembelian detergen per kg ekuivalen memakai nilai pembelian asli dibagi max(total kg cuci, total kg setrika) + pcs aktual (1 pcs = 1 kg). Pembelian tercampur bahan lain tidak menghasilkan angka detergen terpisah tanpa nominal khusus. Laporan bulanan menunjukkan COGS berdasarkan biaya pembelian yang tercatat (bukan valuasi persediaan), hanya menghitung COGS/kg bila gaji lengkap dan volume aktual tersedia.
- Migration `detergent_actual_cycle_and_stock` membuat dua tabel Owner/outlet-scoped dengan RLS dan allowlist; tidak mengubah data lama. Volume dan stok fisik dapat dikoreksi tanpa mengubah transaksi pembelian.

- Kartu COGS ringkas dan tertutup secara default; tombol Detail membuka/melipat seluruh sumber biaya, volume, siklus, dan stok fisik. Pintasan Stok detergen di Beranda langsung membuka detail.

## 1.5.2 — COGS bulanan tanpa input siklus
- COGS berdasarkan pembelian bahan, biaya gaji pegawai, listrik dan PAM pada bulan dan outlet terpilih. Volume otomatis dari slip (max total cuci kiloan, total setrika) + cuci satuan (1 pcs = 1 kg ekuivalen).
- Tidak ada modal maupun formulir pengisian volume siklus detergen setelah pembelian atau dalam laporan. Jika slip belum lengkap, lengkapi di menu Gaji.
- Detail menampilkan pembelian detergen bulan terpilih dan jumlah jerigen bila tercatat. Reorder point tetap 1 jerigen saat order berikutnya, bukan klaim stok fisik saat ini. COGS berbasis transaksi pembelian bulanan, bukan valuasi pemakaian persediaan.
- Data siklus/stok dari versi sebelumnya tetap tersimpan di database, tidak dihapus atau digunakan sebagai syarat COGS.

## 1.5.3 — Gaji bersih konsisten
- Ringkasan slip, laporan bulanan, tahunan, tren, omzet setelah gaji, dan COGS hanya menampilkan/menggunakan gaji bersih (setelah kasbon dan terlambat).
- Komponen slip serta riwayat tetap utuh. Laporan adalah basis gaji bersih, tidak termasuk pembayaran kasbon terpisah, sehingga bukan ukuran biaya tenaga kerja penuh.

## 1.5.4 — Grafik interaktif tren gaji
- Grafik 12 bulan per pegawai; hijau naik, merah turun, ungu tetap atau belum dibandingkan. Ketuk bulan atau pakai tombol panah untuk nominal dan perubahan dari bulan sebelumnya.
- Grafik tidak menganggap bulan kosong sebagai nol; sumbu menampilkan nilai negatif dan nol sesuai data. Rincian 12 bulan tertutup secara default.

## 1.5.5 — Total gaji semua pegawai pada grafik
- Grafik batang ungu meliputi total gaji bersih seluruh pegawai di outlet aktif. Ketuk bulan untuk nominal masing-masing pegawai, jumlah pegawai tercatat, total dan perubahan dari bulan sebelumnya.
- Slip tersimpan menggantikan arsip pegawai/bulan yang sama; tidak ada penghitungan ganda. Bulan tanpa data tidak dianggap nol, kecuali bulan dinyatakan lengkap tanpa slip. Rincian 12 bulan tetap opsional.

## 1.5.6 — Navigasi laporan lebih jelas
- Di atas filter outlet, dua kartu besar Pengeluaran dan Gaji & Omzet dengan ikon, deskripsi, dan indikator aktif pink. Klik untuk berganti laporan.
- Grafik total gaji bersih memakai palet pink, dengan batang terpilih lebih terang. Rincian per pegawai tetap sama.

## 1.5.7 — Interaksi laporan tanpa loncat halaman
- Pemilihan bulan/semester pada grafik Gaji & Omzet berdiri sendiri; tidak mengubah Ringkasan Bulanan, tidak memuat ulang transaksi atau menggeser posisi scroll. Nominal bulan dipilih tersedia pada kotak rincian grafik.
- Grafik total gaji menjaga tinggi panel rincian ketika memilih bulan dengan lebih sedikit pegawai atau tanpa data.
- Refresh periode yang sama mempertahankan hasil sebelumnya sampai hasil baru selesai; pemuatan bulan berbeda tidak menampilkan data periode lama. Dropdown web tidak menarik scroll melalui fokus. Pergantian menu utama/laporan secara sengaja kembali ke atas.

## 1.5.8 — Pengeluaran lebih ringkas
- Laporan Pengeluaran mengikuti outlet aktif Beranda; tidak ada filter outlet atau metode. Semua transaksi lama tetap dihitung pada outlet terpilih. Pilihan periode 4 tombol satu baris.
- Pengeluaran baru manual dan suara tidak meminta metode pembayaran; disimpan sebagai jenis netral 'other'. Metode transaksi pemasukan tetap tersedia. Data lama tidak dimigrasi atau diubah.

## 1.5.9 — Catat transaksi minimalis
- Tombol + Pemasukan dan + Pengeluaran setara; hanya Catat pengeluaran dengan suara menjadi tombol utama dengan ikon mikrofon.
- Area suara menghapus paragraf panjang dan kolom kosong; tetap mempertahankan pertanyaan untuk informasi yang belum lengkap, konfirmasi, serta informasi transkripsi bila diaktifkan.

## 1.5.10 — Contoh perintah suara
- Bubble pembuka dihapus. Contoh kalimat pengeluaran singkat tampil di bawah kolom input sebelum pengguna mulai; pertanyaan dan konfirmasi tetap tampil saat dibutuhkan.

## 1.5.11 — Outlet laporan seragam
- Pengeluaran dan Gaji & Omzet mengikuti outlet aktif Beranda; nama cabang hanya ditampilkan sebagai informasi.
- Shortcut COGS pada Beranda dihapus. COGS tetap dapat dibuka pada Detail di Gaji & Omzet.

## 1.5.12 — Informasi versi aplikasi
- Setelan memuat Tentang aplikasi, versi dan nomor build yang dibaca langsung dari app.json, bukan nilai hardcode. Rilis menggabungkan seluruh penyempurnaan 1.5.7–1.5.11.

### v1.5.13
- Setelan: Kelola transaksi per outlet aktif, periode bulanan, pencarian, revisi detail dan hapus dengan konfirmasi eksplisit. Beranda dan laporan memakai data yang telah direvisi.
- Supabase: RLS Owner tetap berlaku; UPDATE hanya kolom detail, DELETE hanya transaksi pemilik yang disetujui. Perubahan bersamaan dilindungi oleh pengecekan nilai sebelumnya.
- Informasi versi dan build diringkas menjadi satu baris kecil.

### v1.5.14
- Pengeluaran dibatasi pada 11 kategori Owner: Detergen, Pewangi, Plastik & Hanger, Dettol, Kertas Print, Air PAM, Listrik PLN, Wifi, Petty Cash, Kasbon, Gaji.
- Ucapan yang ambigu meminta pilihan kategori berupa tombol; tidak membuat kategori baru. Laporan dan revisi memakai kategori yang sama. Label lama yang jelas dipetakan tanpa mengubah histori, dan yang ambigu ditandai untuk direvisi.
- COGS tetap menjumlahkan bahan laundry, gaji bersih, dan utilitas aktual.

### v1.5.15
- Highlight Ringkasan Tahunan di atas menu Laporan: omzet, pengeluaran total termasuk gaji bersih, pendapatan bersih dan setelah dikurangi target sewa tahunan. Merah jika hasil setelah sewa tidak positif, hijau jika positif. Data yang belum lengkap tidak dibuat-buat.
- Detail ringkasan bulanan dapat dibuka/tutup; proporsi omzet mengikuti 11 kategori baku dengan kasbon ditampilkan terpisah untuk menghindari penghitungan ganda.
- Gaji tahunan dan tren gaji pegawai digabung dalam satu bagian yang dapat dibuka/tutup.

### v1.5.16
- Ringkasan historis bulanan terpisah dari transaksi dan slip gaji, dengan omzet, revenue diterima, pengeluaran total, dan target sewa. Snapshot menggantikan hanya perhitungan periode laporan yang sama, bukan ditambahkan ke transaksi.
- Setelan → Data ringkasan bulanan: pilih outlet aktif, tahun, dan bulan untuk tambah/edit ringkasan, dengan konfirmasi sebelum simpan.
- Histori dilindungi RLS dan hanya pemilik terotorisasi dapat baca/tambah/edit. Data bisnis privat di Supabase, tidak ada data PDF asli dalam repository.
