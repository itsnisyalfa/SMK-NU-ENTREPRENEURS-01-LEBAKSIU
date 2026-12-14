# E-Absensi Sholat — SMK NU Entrepreneur 01 Lebaksiu

Versi antarmuka bermerek sekolah dengan integrasi Supabase (tanpa PHP/MySQL).

## Identitas visual
- Foto gerbang sekolah: `assets/images/sekolah.webp`
- Logo sekolah: `assets/images/logo-sekolah.webp`
- Tema "Zamrud Malam": teal, indigo, emas, dan rose di atas latar ivory, sidebar gelap, mode gelap tersedia. Token warna ada di bagian 11 dan 13 `css/style.css`.
- Foto profil berbentuk potret 2×3; saat diunggah, foto otomatis dipotong ke 600×900 (WebP) dan bisa diperbesar dengan mengetuk foto di halaman Profil.

## Menyiapkan Supabase
1. Sekolah membuat project Supabase pada akun milik sekolah.
2. Gunakan project Supabase yang sudah terhubung dengan aplikasi ini; file schema awal pada ZIP sumber tidak berisi definisi tabel. Jangan menghapus atau membuat ulang tabel yang sudah aktif.
3. Pastikan akun guru dan murid serta data jadwal/absensi sudah tersedia di project Supabase.
4. Isi `js/config.js` dengan Project URL dan anon/publishable key bila berpindah project.
5. Deploy Edge Functions `create-user`, `create-session`, dan `scan-attendance` (kode ada di `supabase/functions`) menggunakan Supabase CLI:
   - `supabase login`
   - `supabase link --project-ref PROJECT_REF`
   - `supabase functions deploy create-user`
   - `supabase functions deploy create-session`
   - `supabase functions deploy scan-attendance`\n   - `supabase functions deploy delete-user`
   - Pastikan secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` tersedia di environment Functions (jangan pernah menaruh service role key di browser).
6. Host file statis ini di hosting HTTPS (cPanel static hosting, Netlify, Vercel, atau sejenisnya).

## Login siswa
Frontend mengharapkan akun Auth dengan email internal berbentuk `NIS@login.smknu.local`; siswa memasukkan NIS dan password. Akun siswa harus dibuat oleh fungsi admin yang aman. Jangan membuat akun Auth menggunakan service-role key di browser.

## Kendali absensi
- Jadwal sholat hanya informasi yang dikelola guru.
- Siswa tidak memiliki tombol input absensi manual.
- Guru membuat sesi QR saat kegiatan sekolah berlangsung.
- Sesi memiliki token acak, tanggal, sholat, masa berlaku, dan status aktif.
- Scan divalidasi oleh Edge Function. Absensi unik per siswa per sesi.
- Tutup sesi dari daftar sesi aktif kapan saja.

## Penting sebelum operasional
Ini adalah paket fondasi implementasi dan UI sekolah. Fungsi `create-user` belum dihubungkan ke formulir tambah siswa; halaman menampilkan keterangan bahwa pembuatan akun harus dilakukan melalui Edge Function. Uji RLS, Edge Functions, kebijakan keamanan, alur pembuatan akun, dan kamera pada project staging sebelum dipakai untuk absensi resmi. Atur waktu jadwal sholat sesuai kebijakan sekolah.


## Penyempurnaan versi UI dan fitur profil

1. Deploy seluruh file frontend dari ZIP ini ke hosting HTTPS.
2. Buka Supabase Dashboard, pilih SQL Editor, lalu jalankan `database/migrations/001_profile_photos_and_reminders.sql` satu kali.
3. Migrasi menambah `avatar_url`, `reminder_enabled`, dan `reminder_minutes` pada tabel `profiles`, membuat bucket Storage `profile-photos`, serta membatasi operasi foto ke folder UUID milik akun yang sedang login. Kolom yang dapat diperbarui pengguna dari browser dibatasi hanya pada tiga kolom fitur baru tersebut.
4. Pastikan kebijakan RLS yang sudah dipakai aplikasi tetap aktif. Jangan menonaktifkan RLS dan jangan menaruh service-role key di frontend.
5. Uji login guru dan murid, QR create/scan, laporan, jadwal, upload/hapus foto, izin notifikasi, dan instalasi PWA pada project staging sebelum dipakai operasional.

### Batasan pengingat dan PWA

- Pengingat jadwal mengambil `prayer_schedules` langsung dari Supabase dan memakai zona waktu `Asia/Jakarta`.
- Pengingat in-app dan Notification API browser diproses selama halaman aplikasi berjalan. Pengingat tidak dijamin muncul ketika browser/aplikasi ditutup.
- Web Push saat aplikasi tertutup belum diaktifkan. Fitur tersebut memerlukan VAPID keys, penyimpanan subscription, endpoint server/Edge Function pengirim push, serta scheduler yang berjalan di server.
- Tombol instalasi memakai `beforeinstallprompt` pada browser yang mendukung. Di iPhone/iPad, aplikasi memberi panduan pemasangan manual melalui Safari.
- Instalasi PWA memerlukan HTTPS (kecuali localhost) dan browser yang mendukung PWA.


## Bukti pendukung absensi QR (versi lanjutan)

1. Jalankan `database/migrations/002_attendance_evidence.sql` setelah migrasi profil 001.
2. Deploy ulang Edge Function: `supabase functions deploy scan-attendance`. Fungsi ini mengembalikan ID absensi setelah QR lolos validasi, dan mengizinkan murid melanjutkan unggahan apabila QR sudah tercatat tetapi lampiran sebelumnya gagal.
3. Murid membuka Scan QR, memvalidasi QR guru, lalu memilih Ambil Foto (kamera) atau Pilih dari Galeri. Format JPG/PNG/WEBP, maksimal 5 MB.
4. Lokasi perangkat bersifat opsional. Izin ditanyakan oleh browser; jika ditolak atau tidak tersedia, absensi tetap bisa dikirim. Wilayah disimpan jika reverse geocoding berhasil.
5. Guru membuka Laporan Absensi dan memilih Lihat bukti. Bucket bukti bersifat privat; foto ditampilkan melalui signed URL sementara dan kebijakan RLS membatasi akses.

Foto hanya lampiran pendukung, bukan bukti otomatis bahwa murid benar-benar melaksanakan sholat. QR tetap menjadi validasi utama.

## Migrasi peningkatan v3
Jalankan `database/migrations/003_profile_biodata_and_classes.sql` melalui SQL Editor Supabase. Migrasi menambah kolom biodata profil dan mengisi daftar kelas awal tanpa menghapus data. Pastikan kebijakan RLS `profiles` mengizinkan pengguna memperbarui profil sendiri dan admin mengelola data siswa/kelas. Deploy fungsi baru `delete-user` sebelum memakai tombol Hapus.


## Pembaruan notifikasi (versi 5)

1. Jalankan `database/migrations/004_schedule_notifications.sql` di Supabase SQL Editor.
2. Deploy ulang Edge Function: `supabase functions deploy create-session`.
3. Login sebagai siswa dan izinkan notifikasi browser dari halaman Profil jika ingin notifikasi sistem operasi/browser.
4. Ketika guru/admin membuat sesi QR, semua akun ber-role `siswa` menerima notifikasi di pusat notifikasi dan toast aplikasi (polling setiap 30 detik).
5. Pengingat waktu sholat yang sudah ada tetap aktif sesuai pengaturan profil.

Autocomplete login dipertahankan: form `autocomplete="on"`, kolom NIS/email `autocomplete="username"`, dan password `autocomplete="current-password"`.

Catatan: notifikasi aplikasi/browser diterima ketika aplikasi atau tab browser masih berjalan. Notifikasi saat browser benar-benar tertutup memerlukan Web Push subscription dan konfigurasi VAPID/push server tambahan.


## Versi final: pengingat offline dan notifikasi sesi QR
- Login mempertahankan `autocomplete="on"`, `username`, dan `current-password` agar pengelola sandi browser tetap berfungsi.
- Jadwal sholat terakhir disimpan lokal setelah berhasil dimuat dari Supabase. Saat offline, pengingat lokal tetap berjalan selama aplikasi/PWA masih terbuka.
- Saat guru membuat sesi QR, Edge Function `create-session` mengirim notifikasi dalam aplikasi ke seluruh profil dengan role `siswa`.
- Banner koneksi menampilkan status offline/online. Ketika koneksi pulih, notifikasi server dimuat kembali.
- Jalankan migrasi `database/migrations/004_schedule_notifications.sql` sebelum deploy Edge Function `create-session`.

Catatan platform: notifikasi jadwal ketika browser/aplikasi benar-benar ditutup memerlukan Web Push dan server terjadwal; JavaScript lokal/service worker saja tidak dapat menjamin alarm pada waktu tertentu saat perangkat sedang offline dan aplikasi tidak aktif.
