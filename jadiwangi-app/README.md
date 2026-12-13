# Gaji Jadiwangi Laundry

Aplikasi Expo untuk penggajian cabang laundry. Menu **Gaji** menghitung slip saat angka berubah. Menu **Laporan** membandingkan gaji bersih karyawan terpilih, gaji bersih pegawai yang tercatat, dan omzet pada bulan terpilih. Grafik tahunan menampilkan Januari sampai Desember serta jumlah gaji kotor dan bersih yang tersedia.

## Profil karyawan

Hubungkan spreadsheet di Setelan. Di menu Gaji, pilih **Daftarkan karyawan**, isi nama unik dan jabatan, aktifkan komponen yang berlaku, lalu isi nominal tetap dan tarif. Pilih nama untuk mencatat kuantitas bulan berjalan. **Atur komposisi** mengubah tarif untuk perhitungan berikutnya. Slip yang telah disimpan tetap menyimpan nominal dan tarif pada saat pencatatan.

Rumus upah cuci adalah total berat dalam kg ÷ 10 × tarif per 10 kg. Dengan tarif Rp3.000, berat 316,65 kg menghasilkan Rp94.995. Isikan berat sekali untuk seluruh periode.

Tab **Karyawan** dibuat otomatis saat profil pertama disimpan. Pemilik dengan deployment lama perlu memperbarui Apps Script ke versi ini melalui **Deploy → Manage deployments → Edit → New version**.

## Cara menghitung

- Gaji kotor adalah gaji pokok, tunjangan, uang makan, setrika, cuci, dan antar jemput.
- Uang makan dihitung dari satu total hari yang dibayar. Setrika dan cuci masing-masing memakai satu total kilogram.
- Tarif awal adalah Rp15.000 per hari uang makan, Rp1.000 per kg setrika, Rp300 per kg cuci, dan Rp5.000 per trip. Setiap komponen dibulatkan ke rupiah.
- Gaji bersih adalah gaji kotor dikurangi total kasbon. Gaji kotor di laporan tahunan menunjukkan biaya gaji sebelum kasbon.
- Angka kosong di laporan menandakan data belum tercatat. Status **Lengkap** dipilih pemilik jika seluruh slip cabang untuk bulan itu sudah tercatat.

## Menghubungkan Google Sheets

Database memakai tab **Penggajian**, **Omzet**, dan arsip opsional **Arsip Gaji**. Jaga spreadsheet tetap privat. Setelan ini dilakukan sekali oleh pemilik spreadsheet.

1. Buka spreadsheet database, pilih **Ekstensi → Apps Script**, lalu isi editor dengan `google-sheets/Code.gs`.
2. Di **Setelan proyek → Properti skrip**, buat `SPREADSHEET_ID` dengan ID spreadsheet dan `API_TOKEN` dengan kunci pribadi sepanjang 14–128 karakter (huruf, angka, tanda hubung, atau garis bawah). Kunci dapat dibuat dengan `openssl rand -hex 32`. Simpan kunci hanya di properti skrip dan Setelan aplikasi.
3. Pilih **Deploy → New deployment → Web app**. Jalankan sebagai pemilik. Endpoint menerima koneksi aplikasi lewat URL `/exec`. Pada akun yang mengizinkan akses **Anyone**, kunci akses melindungi setiap permintaan. Berbagi endpoint saja tidak membuka spreadsheet. Konfirmasi akses Google ketika diminta.
4. Di aplikasi buka **Setelan**, isi URL web app dan kunci akses, lalu pilih **Hubungkan**. Aplikasi memeriksa akses sebelum menyimpan Setelan. Kunci di Android dan iOS tersimpan di penyimpanan aman perangkat. Pada pratinjau web setelan berlaku selama halaman dibuka.

Satu baris gaji disimpan untuk tiap nama pegawai dan periode. Menyimpan nama dan periode yang sama memperbarui slip tersebut. Nama dan periode harus sama dengan yang digunakan pada arsip, termasuk ejaan nama.

Kolom `Penggajian!A:M` adalah `id,periode,nama,jabatan,gaji_pokok,tunjangan,uang_makan,upah_setrika,upah_cuci,upah_antar,kasbon,diubah_pada,input_json`. Kolom `Omzet!A:C` adalah `periode,omzet,cakupan_gaji`. Gunakan periode `YYYY-MM`, nominal rupiah sebagai angka, dan cakupan `lengkap` atau `parsial`.

Kolom `Arsip Gaji!A:G` adalah `id,periode,nama,jabatan,gaji_kotor,gaji_bersih,sumber`. Laporan menyertakan arsip historis yang telah direkonsiliasi. Komponen lama di luar formulir saat ini tercakup dalam angka historisnya.

## Build

```sh
npm ci
npm run typecheck
npm run web
npx expo run:android
npx expo run:ios
```

Build Android membutuhkan Android SDK. Build perangkat iOS membutuhkan macOS dan penandatanganan Apple. Profil `preview` di `eas.json` menghasilkan APK Android dan mendukung distribusi internal iOS setelah proyek Expo dan penandatanganan Apple dikonfigurasi.
