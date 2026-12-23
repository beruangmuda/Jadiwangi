# Jadiwangi Laundry 1.2.0 — Codex upgrade (Owner pilot)

Mobile Expo Android/iOS dan web. Baseline: branch `jadiwangi-app`, sebelumnya versi 1.1.1. **Tidak terhubung ke Emergent.** Database yang direncanakan: Supabase PostgreSQL. Ini branch pengembangan, bukan deployment produksi.

## Fitur
- Beranda keuangan harian: pemasukan/pengeluaran, arus kas bersih, aktivitas, input nominal/kategori/metode/catatan; rupiah dan hari bisnis WIB.
- Pilih outlet, buat outlet, login Owner via Supabase Auth. Tampilan menampilkan demo yang jelas sebelum data asli terhubung; demo hanya di memori, tidak dikirim.
- Modul gaji, profil karyawan, komponen tarif, arsip dan laporan 12 bulan masih tersedia. Form gaji dan laporan tidak kehilangan fungsi perhitungan.
- Cache data per outlet dalam memori, navigasi tidak meminta database ulang; refresh manual, status data dan error jelas. Transaksi tidak ditandai berhasil sampai server mengakui.

## Setup staging (jangan mengubah database produksi)
1. Gunakan proyek Supabase baru/dedicated untuk Codex. Jangan jalankan SQL pada proyek Emergent lama. Terapkan `supabase/migrations/202612230001_owner_finance.sql` hanya setelah review. Tabel berawalan `jw2_`; RLS menolak anon dan membatasi setiap row ke user Owner terautentikasi. Akun antar-owner tidak berbagi data.
2. Buat akun Owner di Supabase Auth. Di menu Setelan, masukkan URL proyek dan **publishable/anon key** (bukan secret atau service role), email, password. Kata sandi tidak dipersist; token native melalui SecureStore, web hanya dalam sesi memori.
3. Buat outlet pilot. Gunakan mode demo bila belum ada proyek. Jangan isi nama pelanggan asli pada demo.
4. Jika perlu data lama, ekspor **salinan** spreadsheet, rekonsiliasi profil, gaji, arsip, serta omzet per bulan, lalu impor menggunakan identitas outlet yang tepat. Belum ada migrasi otomatis atau produksi dilakukan. Google Apps Script dan adaptor Sheets lama disimpan sebagai referensi historis, tidak diimpor App.
5. Uji RLS dua akun, input transaksi duplikat, gagal jaringan, retry, perhitungan gaji, isolasi outlet dan pemulihan backup sebelum pilot. Belum ada portal pegawai/pelanggan, closing, voice input, gateway, atau pengiriman WA. Catatan transaksi adalah arus kas, bukan laba akuntansi. Konfirmasi transaksi masih memerlukan koneksi; pending draft hanya sesi memori. Data ledger append-only pada pilot, koreksi/reversal perlu ditambahkan sebelum live. Pelaporan besar perlu pagination, saat batas 1.000 terdeteksi aplikasi berhenti daripada melaporkan total parsial.

## Development
```sh
npm ci
npm run typecheck
npm run test:unit
npx expo export --platform web
```
Native build dan Supabase live UAT belum dijalankan. Demo tidak mengakses database. Jangan commit credentials, .env, database export, atau data pribadi.
