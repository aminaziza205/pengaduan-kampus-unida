# Portal Pengaduan Gangguan Listrik & Fasilitas Kampus — UNIDA Gontor

Aplikasi web statis sekaligus **Progressive Web App (PWA)** untuk melaporkan gangguan listrik dan fasilitas kampus. Seluruh autentikasi, upload foto bukti, notifikasi real-time, dan CRUD data berjalan langsung dari browser ke **Supabase** menggunakan `@supabase/supabase-js` (CDN). Siap di-deploy ke **Vercel** dan dapat di-install di HP maupun desktop.

## Fitur Utama

- **Autentikasi Lengkap & Aman**:
  - **Masuk & Daftar** dengan identitas UNIDA Gontor, pesan error berbahasa Indonesia, dan tombol ikon mata untuk melihat kata sandi.
  - **Lupa Kata Sandi** (*Reset Password* via tautan email Supabase Auth).
- **Role-based Access (3 Peran)**:
  - **Mahasiswa & Dosen** — Beranda, Ajukan Laporan (dengan upload foto bukti), Riwayat & Status (laporan sendiri), dan Tentang.
  - **Admin & Petugas** — Panel **Kelola Laporan** (tinjau laporan, detail, ubah status, hapus satuan atau bersihkan massal laporan berstatus *Selesai*), **Kelola Pengguna** (ubah peran & hapus pengguna), dan Tentang.
  - **Tentang** — Dapat diakses semua peran, termasuk dari tautan cepat **"Tentang aplikasi"** di halaman Login.
- **Formulir Pengaduan & Upload Foto**:
  - 7 kategori gangguan kelistrikan/fasilitas, pilihan lantai (1–4) dan nomor ruangan dinamis (101–135, 201–235, 301–335, 401–435).
  - Upload foto bukti JPG/PNG/WEBP maksimal 2 MB dengan pratinjau ke Supabase Storage (`bukti-pengaduan`).
- **Notifikasi Real-time**:
  - Ikon lonceng dengan badge angka merah, panel dropdown notifikasi, tombol *Tandai semua dibaca*, toast alert, dan pop-up browser (`Notification API`) menggunakan Supabase Realtime (`postgres_changes`).
  - Admin & Petugas menerima notifikasi real-time saat laporan baru masuk; Mahasiswa & Dosen menerima notifikasi saat status laporannya diperbarui.
- **Progressive Web App (PWA)**:
  - Dilengkapi `manifest.json`, Service Worker (`sw.js`) untuk caching aset statis & fallback offline, serta tombol **Install Aplikasi** otomatis.
- **Keamanan**: RLS Supabase membatasi akses per pengguna/peran; `config.js` diabaikan oleh `.gitignore` dan dibangkitkan saat build di Vercel dari Environment Variables.

## Struktur File

| File | Fungsi |
| --- | --- |
| `index.html` | Halaman tunggal: autentikasi (Masuk/Daftar/Lupa Sandi), seluruh halaman aplikasi, dialog detail, dialog konfirmasi, dan konten Tentang. |
| `style.css` | Seluruh styling responsif (variabel `:root`, stepper, callout, toast, dropdown notifikasi). |
| `app.js` | Logika aplikasi: auth, recovery password, upload & hapus Storage, CRUD `pengaduan` & `profiles`, RPC, Realtime, dan PWA. |
| `build-config.js` | Script build Vercel untuk menghasilkan `config.js` dari Environment Variables (`SUPABASE_URL` & `SUPABASE_PUBLISHABLE_KEY`). |
| `config.example` / `config.js` | Konfigurasi lokal Supabase (`config.js` masuk `.gitignore`, tidak ikut ter-push ke GitHub). |
| `manifest.json` & `sw.js` | Konfigurasi PWA, ikon (`icons/`), dan Service Worker untuk caching & mode offline. |
| `supabase.sql` | Skema database final: tabel, migrasi, fungsi & trigger, RPC, RLS policies, Storage bucket, Realtime, dan seed 3 akun resmi. |
| `vercel.json` | Konfigurasi deploy Vercel (`buildCommand: node build-config.js`, `cleanUrls`, dan header keamanan). |
| `README.md` | Dokumentasi ini. |

---

## Langkah 1 — Siapkan Supabase

1. Buka [https://supabase.com/dashboard](https://supabase.com/dashboard) dan buka proyek Supabase Anda.
2. Masuk ke **SQL Editor** → **New query**.
3. Salin **seluruh isi file `supabase.sql`** ke editor (ganti placeholder `GANTI_PASSWORD_...` dengan kata sandi pilihan Anda), lalu klik **Run**.
   - File ini aman dijalankan berulang kali (*idempotent*).
   - Mengaktifkan ekstensi `pgcrypto`, tabel `profiles` & `pengaduan`, trigger (`handle_new_auth_user`, `updated_at`), RPC (`get_pengaduan_summary`, `admin_update_user_role`, `admin_delete_user`), RLS policies (termasuk `DELETE` laporan), bucket Storage `bukti-pengaduan`, publikasi `supabase_realtime`, dan 3 akun resmi.

Cek cepat di SQL Editor:

```sql
-- Cek 3 akun resmi
select email, role from public.profiles order by role;

-- Cek bucket bukti-pengaduan
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'bukti-pengaduan';

-- Cek 3 RPC
select proname from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('get_pengaduan_summary', 'admin_update_user_role', 'admin_delete_user');
```

## Langkah 2 — Pengaturan Supabase Auth

Di dashboard Supabase → **Authentication**:

1. **URL Configuration**
   - `Site URL`: isi domain Vercel Anda (mis. `https://nama-proyek.vercel.app`), atau URL lokal saat uji coba.
   - `Redirect URLs`: tambahkan `https://nama-proyek.vercel.app/**` (penting untuk tautan *Lupa kata sandi* dan konfirmasi email).
2. **Sign In / Providers → Email**
   - Pastikan **Allow new users to sign up** dan provider **Email** aktif.
   - Untuk demo/uji coba tanpa verifikasi email, matikan **Confirm email**.
3. **Akun resmi** (dari seed `supabase.sql`):
   - **Admin & Petugas:** `admin.portal@gmail.com`
   - **Mahasiswa:** `mahasiswa.portal@gmail.com`
   - **Dosen:** `dosen.portal@gmail.com`

## Langkah 3 — Konfigurasi Lokal (`config.js`)

File `config.js` diabaikan oleh Git (`.gitignore`) agar key Supabase tidak ikut ter-push ke GitHub. Untuk uji lokal, buat `config.js` di root folder:

```js
window.APP_CONFIG = {
    SUPABASE_URL: "https://PROJECT_ID.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "YOUR_SUPABASE_PUBLISHABLE_KEY",
    STORAGE_BUCKET: "bukti-pengaduan",
    MAX_PHOTO_SIZE: 2 * 1024 * 1024,
    ALLOWED_PHOTO_TYPES: ["image/jpeg", "image/png", "image/webp"]
};
```

> Jangan pernah menaruh `service_role` / secret key di file frontend mana pun.

## Langkah 4 — Uji Lokal

Jangan membuka `index.html` langsung lewat `file://`. Jalankan lewat server lokal (mis. XAMPP atau `npx serve -l 5500`):

```bash
npx serve -l 5500
```

## Langkah 5 — Deploy ke Vercel

1. Push proyek ke GitHub.
2. Buka [https://vercel.com/new](https://vercel.com/new) → **Import Git Repository**.
3. Di bagian **Environment Variables**, tambahkan:
   - `SUPABASE_URL`: URL proyek Supabase Anda
   - `SUPABASE_PUBLISHABLE_KEY`: Publishable key (`anon key`) proyek Supabase Anda
4. Klik **Deploy**. (`vercel.json` otomatis menjalankan `node build-config.js` untuk membuat `config.js` saat build).
5. Setelah live, salin domain Vercel Anda ke **Supabase → Authentication → URL Configuration** (`Site URL` & `Redirect URLs`).

---

**Pengembang:** Akhmad Amin Aziza - A1 · Portal Pengaduan Gangguan Listrik & Fasilitas Kampus · Universitas Darussalam Gontor
