# Portal Pengaduan Gangguan Listrik & Fasilitas Kampus — UNIDA Gontor

Aplikasi web statis (HTML + CSS + JavaScript) untuk melaporkan gangguan listrik dan fasilitas kampus. Seluruh autentikasi, upload foto bukti, dan CRUD data berjalan langsung dari browser ke **Supabase** menggunakan `@supabase/supabase-js` (CDN). Tidak memerlukan server PHP maupun session PHP, sehingga siap di-deploy ke **Vercel**.

## Fitur

- **Login & Register compact** dengan identitas UNIDA Gontor, responsif, pesan error berbahasa Indonesia, serta tombol ikon mata untuk menampilkan/menyembunyikan kata sandi.
- **Role-based access** (4 peran, 2 kelompok akses + halaman bersama):
  - **Mahasiswa & Dosen** — akses sama persis: Beranda, Ajukan Laporan (dengan upload foto), Riwayat & Status (hanya laporan sendiri), dan Tentang.
  - **Petugas & Admin** — panel Kelola Laporan (lihat semua laporan, detail, ubah status) dan Tentang; menu khusus pelapor tidak ditampilkan.
  - **Admin saja** — panel Kelola Pengguna (ubah peran akun lain); peran sendiri tidak dapat diubah.
  - **Tentang** — dapat dibuka semua peran, termasuk lewat tautan cepat **"Tentang aplikasi"** di halaman Login sebelum masuk.
- **Formulir pengaduan** dengan 7 kategori gangguan sesuai proposal, pilihan lantai (1–4) dan nomor ruangan dinamis (101–135, 201–235, 301–335, 401–435), serta **upload foto bukti** JPG/PNG/WEBP maksimal 2 MB dengan pratinjau.
- **Foto bukti** tersimpan di Supabase Storage bucket publik `bukti-pengaduan` dan tampil di riwayat pelapor maupun panel Petugas/Admin.
- **Riwayat & detail status** (Menunggu → Diproses → Selesai) dengan timeline dan kode pelacakan UUID.
- **Halaman Tentang** berisi latar belakang & tujuan aplikasi, alur Menunggu → Diproses → Selesai, panduan 7 kategori gangguan, keamanan, cakupan lokasi, dan info pengembang **Akhmad Amin Aziza - A1**.
- **Keamanan**: RLS Supabase membatasi data per pengguna/peran; publishable key aman dipakai di frontend.

## Struktur File

| File | Fungsi |
| --- | --- |
| `index.html` | Halaman tunggal: layar login/register, seluruh halaman aplikasi, dialog detail, dan konten Tentang (template bersama). |
| `style.css` | Seluruh styling ringkas (variabel `:root`, responsif, tanpa dependensi eksternal). |
| `config.js` | URL & publishable key Supabase, nama bucket, batas ukuran foto. |
| `app.js` | Logika aplikasi: auth, upload Storage, CRUD tabel `pengaduan` & `profiles`, RPC, Tentang. |
| `supabase.sql` | **Query SQL final**: ekstensi & tabel, fungsi & trigger, RLS & policies, Storage, seed 4 akun resmi. |
| `vercel.json` | Konfigurasi deploy statis Vercel + header keamanan. |
| `README.md` | Panduan ini. |

> Catatan: `api.php` dan `perbaikan_auth.sql` lama sudah tidak dipakai dan telah dihapus. Jangan menaruh `service_role` key di frontend.

---

## Langkah 1 — Siapkan Supabase

1. Buka [https://supabase.com/dashboard](https://supabase.com/dashboard) dan buka proyek Supabase Anda.
2. Masuk ke **SQL Editor** → **New query**.
3. Salin **seluruh isi file `supabase.sql`** ke editor, lalu klik **Run**.
   - File ini aman dijalankan berulang kali (idempotent).
   - File ini membuat/memperbarui tabel `profiles` & `pengaduan`, fungsi & trigger (`handle_new_auth_user`, `updated_at`), RPC (`get_pengaduan_summary`, `admin_update_user_role`, `admin_delete_user`), policy RLS (termasuk `DELETE` laporan oleh Admin & Petugas), bucket Storage `bukti-pengaduan` beserta policy-nya, dan **3 akun resmi** (Admin & Petugas, Mahasiswa, Dosen).
   - Seed tidak lagi memakai `exception when others`, jadi jika ada error SQL Editor akan menampilkannya apa adanya (tidak dilewati diam-diam).
   - Hasil akhir skrip menampilkan tabel verifikasi: **4 baris** akun resmi dengan `email_confirmed = true` dan `identities = 1`.

### Susunan `supabase.sql`

1. **Ekstensi & Tabel** — `pgcrypto`, tabel `public.profiles` dan `public.pengaduan`, normalisasi check constraint peran, serta migrasi data lama (label kategori dan status).
2. **Fungsi & Trigger Otomatis** — `current_user_role()`, `handle_new_auth_user()` + trigger `on_auth_user_created`, backfill profil, trigger `updated_at` pengaduan, RPC `get_pengaduan_summary()`, RPC `admin_update_user_role()`, dan RPC `admin_delete_user()`.
3. **RLS & Policies** — Mahasiswa/Dosen hanya membaca & membuat laporannya sendiri (status wajib `Menunggu`); Petugas/Admin membaca semua laporan, mengubah status, dan menghapus laporan; profil hanya bisa dibaca sendiri atau oleh Petugas/Admin.
4. **Storage** — bucket publik `bukti-pengaduan` (maks 2 MB, `image/jpeg`, `image/png`, `image/webp`) + policy lihat/upload/hapus.
5. **Seed Akun Resmi** — 4 akun terkonfirmasi di `auth.users`, `auth.identities` (termasuk `provider_id`), dan `public.profiles`.

Setelah menjalankan SQL, cek cepat di SQL Editor:

```sql
-- Harus ada 4 akun resmi
select email, role from public.profiles order by role;

-- Harus ada bucket bukti-pengaduan
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'bukti-pengaduan';

-- Harus ada 3 RPC
select proname from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('get_pengaduan_summary', 'admin_update_user_role', 'admin_delete_user');
```

## Langkah 2 — Pengaturan Supabase Auth

Di dashboard Supabase → **Authentication**:

1. **URL Configuration**
   - `Site URL`: isi domain Vercel Anda setelah deploy (mis. `https://nama-proyek.vercel.app`), sementara saat uji lokal boleh `http://localhost:5500`.
   - `Redirect URLs`: tambahkan `https://nama-proyek.vercel.app/**` dan `http://localhost:5500/**`.
2. **Providers → Email**
   - Pastikan provider Email aktif dan **Allow new users to sign up** aktif.
   - Untuk uji coba/demo tanpa kirim email, matikan **Confirm email** agar pendaftaran langsung mendapat sesi. Jika tetap aktif, pendaftar harus mengklik tautan konfirmasi di Gmail (disarankan memakai SMTP sendiri agar tidak terkena batas kirim email bawaan Supabase).
3. **Akun resmi** (dari seed `supabase.sql`, sudah terkonfirmasi):
   - **Admin & Petugas:** `admin.portal@gmail.com`
   - **Mahasiswa:** `mahasiswa.portal@gmail.com`
   - **Dosen:** `dosen.portal@gmail.com`

> Atur kata sandi masing-masing akun pada bagian seed `supabase.sql` sebelum dijalankan di SQL Editor. Peran akun lain bisa diatur Admin lewat panel **Kelola Pengguna**.

## Langkah 3 — Konfigurasi `config.js` & Vercel

File `config.js` diabaikan oleh Git (`.gitignore`) agar key Supabase tidak ikut ter-push ke GitHub. Untuk uji lokal, buat `config.js` dengan format:

```js
window.APP_CONFIG = {
    SUPABASE_URL: "https://PROJECT_ID.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "YOUR_SUPABASE_PUBLISHABLE_KEY",
    STORAGE_BUCKET: "bukti-pengaduan",
    MAX_PHOTO_SIZE: 2 * 1024 * 1024,
    ALLOWED_PHOTO_TYPES: ["image/jpeg", "image/png", "image/webp"]
};
```

Untuk deploy ke **Vercel**, tambahkan `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` pada **Project Settings → Environment Variables**. Script `build-config.js` akan otomatis membuat `config.js` saat build. Jangan pernah menggunakan `service_role`/secret key.

## Langkah 4 — Uji Lokal

Jangan membuka `index.html` langsung lewat `file://`. Gunakan server statis sederhana:

```bash
# Opsi 1: Python
python -m http.server 5500

# Opsi 2: Node
npx serve -l 5500
```

Buka `http://localhost:5500`. XAMPP juga bisa dipakai (`http://localhost/pengaduan%20kampus%20fix/`), tetapi PHP tidak lagi diperlukan.

Checklist uji:

1. **Tentang dari halaman Login** → klik tautan "Tentang aplikasi" → dialog Tentang tampil (latar belakang, tujuan, alur, 7 kategori, pengembang **Akhmad Amin Aziza - A1**).
2. Login akun **Mahasiswa** → cek menu Beranda, Ajukan Laporan, Riwayat & Status, Tentang → buat laporan + upload foto → cek foto tampil di **Riwayat & Status** dan salin kode pelacakan.
3. Login akun **Dosen** → pastikan akses & tampilan sama dengan Mahasiswa.
4. Login akun **Petugas** → buka **Kelola Laporan** → lihat detail & foto → ubah status menjadi **Diproses** lalu **Selesai**; pastikan menu Kelola Pengguna tidak muncul.
5. Login akun **Mahasiswa** kembali → status di riwayat dan hasil pelacakan berubah.
6. Login **Admin** → **Kelola Laporan** + **Kelola Pengguna** → ubah peran akun lain; akun sendiri tidak dapat diubah; pastikan tidak bisa menurunkan Admin terakhir.
7. Logout → halaman login muncul; membuka `#riwayat` atau `#kelola` tanpa login tetap diarahkan ke layar login.
8. Cek konsol browser (F12) tetap bersih tanpa error.

## Langkah 5 — Deploy ke Vercel

### Opsi A — Lewat GitHub (disarankan)

1. Buat repositori baru di GitHub lalu unggah seluruh isi folder proyek (minimal `index.html`, `style.css`, `app.js`, `config.js`, `vercel.json`).
2. Buka [https://vercel.com/new](https://vercel.com/new) → **Import Git Repository** → pilih repositori tersebut.
3. Pengaturan proyek:
   - **Framework Preset**: `Other`
   - **Build Command**: kosongkan
   - **Output Directory**: biarkan default (`.`) atau kosongkan
   - **Install Command**: kosongkan
   - **Root Directory**: `./`
4. Klik **Deploy**. Vercel memberi URL seperti `https://nama-proyek.vercel.app`.

### Opsi B — Lewat Vercel CLI

```bash
npm install -g vercel
vercel login
vercel          # deploy preview
vercel --prod   # deploy produksi
```

Saat ditanya, pilih pengaturan default; proyek ini murni statis tanpa build step.

### Setelah Deploy

1. Salin URL produksi Vercel Anda.
2. Kembali ke Supabase → **Authentication → URL Configuration**:
   - Ubah **Site URL** ke URL Vercel.
   - Tambahkan `https://nama-proyek.vercel.app/**` ke **Redirect URLs**.
3. Buka URL Vercel, lakukan hard refresh (`Ctrl+F5`), lalu uji login dengan keempat akun resmi.

## Troubleshooting

| Gejala | Penyebab & Solusi |
| --- | --- |
| `Email atau kata sandi salah` untuk akun resmi | Jalankan ulang `supabase.sql` (bagian 5 Seed Akun Resmi) atau periksa email/kata sandi. |
| Error saat menjalankan bagian seed di SQL Editor | Baca pesan error yang tampil (seed tidak lagi dilewati diam-diam), lalu laporkan/perbaiki baris terkait. |
| `Function ... not found` / `PGRST202` | `supabase.sql` belum dijalankan lengkap. Jalankan ulang seluruh file, lalu refresh halaman. |
| `Bucket "bukti-pengaduan" belum tersedia` | Bagian Storage pada `supabase.sql` gagal/belum jalan. Jalankan ulang file tersebut. |
| Upload foto gagal / `Izin akses database ditolak` | Pastikan sudah login dan policy Storage terpasang; cek juga ukuran ≤ 2 MB dan format JPG/PNG/WEBP. |
| `Email address "...@gmail.com" is invalid` | Validasi Supabase Auth menolak username Gmail < 6 karakter. Gunakan mis. `nama.anda@gmail.com`. |
| `Batas pengiriman email Supabase sedang tercapai` | Kuota email bawaan Supabase habis (rate limit). Tunggu ±1 jam, gunakan akun resmi, atau atur SMTP sendiri di Supabase. |
| Pendaftaran berhasil tapi login gagal `Email belum dikonfirmasi` | Klik tautan konfirmasi di Gmail, atau matikan **Confirm email** di Supabase untuk demo. |
| Halaman putih / `Library Supabase gagal dimuat` | Periksa koneksi internet / pemblokir skrip; pastikan CDN `cdn.jsdelivr.net` dapat diakses. |
| `Tidak dapat terhubung ke Supabase` | Periksa `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` di `config.js`. |

## Keamanan

- `SUPABASE_PUBLISHABLE_KEY` memang dirancang publik untuk frontend; perlindungan data sepenuhnya bergantung pada RLS dan RPC di `supabase.sql`.
- Peran Admin/Petugas tidak bisa didaftarkan lewat form publik; trigger hanya menerima `dosen` atau fallback `mahasiswa`.
- `pengaduan` hanya bisa di-insert oleh Mahasiswa/Dosen untuk dirinya sendiri dengan status `Menunggu`; perubahan status hanya oleh Petugas/Admin.
- Perubahan peran dan penghapusan pengguna hanya lewat RPC `admin_update_user_role` dan `admin_delete_user` yang memverifikasi peran Admin di database (bukan hanya di tampilan).
- Jangan pernah menaruh secret key / `service_role` key di file apa pun dalam proyek frontend ini.

---

**Pengembang:** Akhmad Amin Aziza - A1 · Portal Pengaduan Gangguan Listrik & Fasilitas Kampus · Universitas Darussalam Gontor
