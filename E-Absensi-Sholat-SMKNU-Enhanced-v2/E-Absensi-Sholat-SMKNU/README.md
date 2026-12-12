# E-Absensi Sholat — SMK NU Entrepreneur 01 Lebaksiu

Versi antarmuka bermerek sekolah dengan integrasi Supabase (tanpa PHP/MySQL).

## Identitas visual
- Foto gerbang sekolah: `assets/images/sekolah.webp`
- Logo sekolah: `assets/images/logo-sekolah.webp`
- Warna utama navy dan hijau.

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
   - `supabase functions deploy scan-attendance`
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
