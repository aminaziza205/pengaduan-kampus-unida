-- ============================================================================
-- supabase.sql
-- Portal Pengaduan Gangguan Listrik dan Fasilitas Kampus - UNIDA Gontor
-- ----------------------------------------------------------------------------
-- Cara pakai: salin SELURUH isi file ini ke Supabase SQL Editor, lalu klik Run.
-- Aman dijalankan berulang kali (idempotent) untuk database baru maupun lama.
--
-- Susunan file:
--   1. Ekstensi & Tabel     : profiles, pengaduan, migrasi data lama
--   2. Fungsi & Trigger     : handle_new_auth_user, updated_at, RPC
--   3. RLS & Policies       : Mahasiswa/Dosen dan Petugas/Admin
--   4. Storage              : bucket publik "bukti-pengaduan" & policies
--   5. Seed Akun Resmi      : Admin, Petugas, Mahasiswa, Dosen
-- ============================================================================


-- ============================================================================
-- 1. EKSTENSI & TABEL
-- ============================================================================
create extension if not exists pgcrypto with schema extensions;

-- 1.1 Profil publik pengguna (terhubung ke auth.users).
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null,
    email text,
    role text not null default 'mahasiswa'
        check (role in ('mahasiswa', 'dosen', 'petugas', 'admin')),
    created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();

-- 1.2 Pengaduan gangguan listrik & fasilitas.
create table if not exists public.pengaduan (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete set null,
    kategori text not null,
    gedung text not null,
    lantai text not null,
    ruangan text not null,
    keterangan text not null,
    foto text,
    status text not null default 'Menunggu',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.pengaduan add column if not exists foto text;
alter table public.pengaduan add column if not exists updated_at timestamptz not null default now();
alter table public.pengaduan alter column user_id drop not null;

-- 1.3 Normalisasi check constraint peran pada profiles (database lama).
do $$
declare
    existing_constraint record;
begin
    for existing_constraint in
        select conname
        from pg_constraint
        where conrelid = 'public.profiles'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%role%'
    loop
        execute format('alter table public.profiles drop constraint %I', existing_constraint.conname);
    end loop;
end;
$$;

update public.profiles
set role = case
    when role = 'petugas' then 'admin'
    when role in ('mahasiswa', 'dosen', 'admin') then role
    else 'mahasiswa'
end;

alter table public.profiles
    add constraint profiles_role_check
    check (role in ('mahasiswa', 'dosen', 'admin'));

-- 1.4 Migrasi data lama pengaduan.
-- Lepas check constraint lama (kategori/status/foto) agar data lama bisa
-- dinormalisasi ke label final tanpa melanggar constraint lama.
do $$
declare
    existing_constraint record;
begin
    for existing_constraint in
        select conname
        from pg_constraint
        where conrelid = 'public.pengaduan'::regclass
          and contype = 'c'
          and (
              pg_get_constraintdef(oid) ilike '%kategori%'
              or pg_get_constraintdef(oid) ilike '%status%'
              or pg_get_constraintdef(oid) ilike '%foto%'
          )
    loop
        execute format('alter table public.pengaduan drop constraint %I', existing_constraint.conname);
    end loop;
end;
$$;

-- Petakan label kategori lama ke 7 kategori final.
update public.pengaduan
set kategori = case kategori
    when 'Lampu Mati' then 'Lampu ruang kelas mati'
    when 'Kipas Rusak' then 'Kipas angin tidak berfungsi'
    when 'AC Rusak' then 'AC tidak menyala'
    when 'Stop Kontak Rusak' then 'Stop kontak rusak'
    when 'Listrik Padam' then 'Listrik padam pada gedung tertentu'
    when 'Saklar Rusak' then 'Saklar lampu rusak'
    when 'MCB Turun' then 'MCB turun/sering trip'
    else kategori
end;

-- Normalisasi status lama.
update public.pengaduan
set status = case lower(btrim(status))
    when 'menunggu' then 'Menunggu'
    when 'proses' then 'Diproses'
    when 'diproses' then 'Diproses'
    when 'selesai' then 'Selesai'
    else 'Menunggu'
end;

alter table public.pengaduan
    add constraint pengaduan_kategori_check check (
        kategori in (
            'Lampu ruang kelas mati',
            'Kipas angin tidak berfungsi',
            'Stop kontak rusak',
            'AC tidak menyala',
            'Listrik padam pada gedung tertentu',
            'Saklar lampu rusak',
            'MCB turun/sering trip'
        )
    );

alter table public.pengaduan
    add constraint pengaduan_status_check
    check (status in ('Menunggu', 'Diproses', 'Selesai'));

alter table public.pengaduan
    add constraint pengaduan_foto_check
    check (foto is null or foto ~ '^https://');


-- ============================================================================
-- 2. FUNGSI & TRIGGER OTOMATIS
-- ============================================================================

-- 2.1 Helper peran pengguna aktif (dipakai policy RLS & RPC admin).
-- security definer + search_path kosong agar tidak terkena RLS profiles.
drop function if exists public.current_user_role() cascade;

create function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select profile.role
    from public.profiles as profile
    where profile.id = auth.uid();
$$;

revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

-- 2.2 Trigger auth.users -> public.profiles (handle_new_auth_user).
-- Hentikan trigger lama di auth.users yang memanggil fungsi di schema public,
-- supaya tidak ada dua trigger yang saling menimpa saat pendaftaran.
do $$
declare
    existing_trigger record;
begin
    for existing_trigger in
        select t.tgname
        from pg_trigger as t
        join pg_proc as p on p.oid = t.tgfoid
        join pg_namespace as n on n.oid = p.pronamespace
        where t.tgrelid = 'auth.users'::regclass
          and not t.tgisinternal
          and n.nspname = 'public'
    loop
        execute format('drop trigger if exists %I on auth.users', existing_trigger.tgname);
    end loop;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_created_profile on auth.users;
drop function if exists public.handle_new_auth_user() cascade;

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    requested_role text;
    display_name text;
begin
    -- Peran dari metadata pendaftaran dibatasi: hanya dosen, selain itu mahasiswa.
    -- Admin dan Petugas hanya bisa diberikan lewat seed / panel admin (RPC).
    requested_role := lower(coalesce(new.raw_user_meta_data ->> 'role', ''));
    display_name := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120), '');

    insert into public.profiles (id, full_name, email, role)
    values (
        new.id,
        coalesce(
            display_name,
            nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
            'Pengguna Kampus'
        ),
        new.email,
        case when requested_role = 'dosen' then 'dosen' else 'mahasiswa' end
    )
    on conflict (id) do update
    set
        full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name),
        email = coalesce(nullif(public.profiles.email, ''), excluded.email);

    return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
    after insert on auth.users
    for each row
    execute function public.handle_new_auth_user();

-- Backfill profil untuk pengguna yang sudah terdaftar sebelum skema ini.
insert into public.profiles (id, full_name, email, role)
select
    auth_user.id,
    coalesce(
        nullif(left(btrim(coalesce(auth_user.raw_user_meta_data ->> 'full_name', '')), 120), ''),
        nullif(split_part(coalesce(auth_user.email, ''), '@', 1), ''),
        'Pengguna Kampus'
    ),
    auth_user.email,
    case
        when lower(coalesce(auth_user.raw_user_meta_data ->> 'role', '')) = 'dosen' then 'dosen'
        else 'mahasiswa'
    end
from auth.users as auth_user
on conflict (id) do nothing;

update public.profiles as profile
set email = auth_user.email
from auth.users as auth_user
where profile.id = auth_user.id
  and (profile.email is null or profile.email = '');

-- 2.3 Trigger updated_at pengaduan (sekaligus menormalisasi status).
drop trigger if exists set_pengaduan_updated_at on public.pengaduan;
drop function if exists public.set_pengaduan_updated_at() cascade;

create function public.set_pengaduan_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.status := case lower(btrim(new.status))
        when 'menunggu' then 'Menunggu'
        when 'proses' then 'Diproses'
        when 'diproses' then 'Diproses'
        when 'selesai' then 'Selesai'
        else new.status
    end;
    new.updated_at := now();
    return new;
end;
$$;

revoke all on function public.set_pengaduan_updated_at() from public, anon, authenticated;

create trigger set_pengaduan_updated_at
    before update on public.pengaduan
    for each row
    execute function public.set_pengaduan_updated_at();

-- 2.4 RPC ringkasan laporan: get_pengaduan_summary().
-- Tutup RPC lama yang tidak dipakai lagi (termasuk submit_pengaduan yang
-- sebelumnya bisa dipanggil anonim). Drop berdasarkan nama fungsi agar semua
-- variasi signature lama ikut terhapus.
do $$
declare
    legacy_function record;
begin
    for legacy_function in
        select p.proname, pg_get_function_identity_arguments(p.oid) as args
        from pg_proc as p
        join pg_namespace as n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('submit_pengaduan', 'get_pengaduan_status')
    loop
        execute format(
            'drop function if exists public.%I(%s) cascade',
            legacy_function.proname,
            legacy_function.args
        );
    end loop;
end;
$$;

-- security invoker -> RLS berlaku: pelapor menghitung laporannya sendiri,
-- Petugas/Admin menghitung seluruh laporan.
drop function if exists public.get_pengaduan_summary();

create function public.get_pengaduan_summary()
returns table (
    total bigint,
    pending bigint,
    in_progress bigint,
    completed bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
    select
        count(*)::bigint,
        count(*) filter (where status = 'Menunggu')::bigint,
        count(*) filter (where status = 'Diproses')::bigint,
        count(*) filter (where status = 'Selesai')::bigint
    from public.pengaduan;
$$;

revoke all on function public.get_pengaduan_summary() from public, anon;
grant execute on function public.get_pengaduan_summary() to authenticated;

-- 2.5 RPC ubah peran pengguna: admin_update_user_role(uuid, text) (khusus Admin).
drop function if exists public.admin_update_user_role(uuid, text);

create function public.admin_update_user_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    target_role text;
    admin_count bigint;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Login diperlukan.';
    end if;
    if public.current_user_role() is distinct from 'admin' then
        raise exception using errcode = '42501', message = 'Hanya admin yang dapat mengubah peran.';
    end if;
    if p_role is null or p_role not in ('mahasiswa', 'dosen', 'admin') then
        raise exception 'Peran akun tidak valid.';
    end if;
    if p_user_id = auth.uid() then
        raise exception 'Admin tidak dapat mengubah perannya sendiri.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('portal-profile-role-update'));

    select profile.role
    into target_role
    from public.profiles as profile
    where profile.id = p_user_id;

    if target_role is null then
        raise exception 'Pengguna tidak ditemukan.';
    end if;

    if target_role = 'admin' and p_role <> 'admin' then
        select count(*)
        into admin_count
        from public.profiles as profile
        where profile.role = 'admin';

        if admin_count <= 1 then
            raise exception 'Peran admin terakhir tidak dapat dihapus.';
        end if;
    end if;

    update public.profiles
    set role = p_role
    where id = p_user_id;
end;
$$;

revoke all on function public.admin_update_user_role(uuid, text) from public, anon;
grant execute on function public.admin_update_user_role(uuid, text) to authenticated;

-- 2.6 RPC hapus pengguna: admin_delete_user(uuid) (khusus Admin).
-- Menghapus profil publik & akun auth.users sekaligus. Relasi pengaduan.user_id
-- diset ON DELETE SET NULL sehingga riwayat laporan tetap aman.
drop function if exists public.admin_delete_user(uuid);

create function public.admin_delete_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    target_role text;
    admin_count bigint;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Login diperlukan.';
    end if;
    if public.current_user_role() is distinct from 'admin' then
        raise exception using errcode = '42501', message = 'Hanya admin yang dapat menghapus pengguna.';
    end if;
    if target_user_id is null then
        raise exception 'ID pengguna tidak valid.';
    end if;
    if target_user_id = auth.uid() then
        raise exception 'Admin tidak dapat menghapus akunnya sendiri.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('portal-profile-role-update'));

    select profile.role
    into target_role
    from public.profiles as profile
    where profile.id = target_user_id;

    if target_role is null and not exists (select 1 from auth.users where id = target_user_id) then
        raise exception 'Pengguna tidak ditemukan.';
    end if;

    if target_role = 'admin' then
        select count(*)
        into admin_count
        from public.profiles as profile
        where profile.role = 'admin';

        if admin_count <= 1 then
            raise exception 'Akun admin terakhir tidak dapat dihapus.';
        end if;
    end if;

    -- Pastikan relasi pengaduan dilepas sebelum hapus user (aman meski FK lama belum SET NULL)
    update public.pengaduan
    set user_id = null
    where user_id = target_user_id;

    delete from public.profiles
    where id = target_user_id;

    delete from auth.users
    where id = target_user_id;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;


-- ============================================================================
-- 3. RLS & POLICIES (MAHASISWA/DOSEN DAN PETUGAS/ADMIN)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.pengaduan enable row level security;

grant usage on schema public to anon, authenticated;

-- Bersihkan semua policy lama di profiles & pengaduan agar bisa dibuat ulang
-- dengan benar (termasuk melepas ketergantungan pada fungsi lama).
do $$
declare
    existing_policy record;
begin
    for existing_policy in
        select policyname, tablename
        from pg_policies
        where schemaname = 'public'
          and tablename in ('profiles', 'pengaduan')
    loop
        execute format(
            'drop policy if exists %I on public.%I',
            existing_policy.policyname,
            existing_policy.tablename
        );
    end loop;
end;
$$;

-- 3.1 profiles
-- Pengguna hanya bisa membaca profilnya sendiri; Petugas/Admin bisa membaca
-- semua profil (untuk nama pelapor & panel admin). Perubahan peran hanya
-- melalui RPC admin_update_user_role (security definer), bukan UPDATE langsung.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;

create policy "profiles_select_own_or_staff"
    on public.profiles
    for select
    to authenticated
    using (
        id = (select auth.uid())
        or public.current_user_role() = 'admin'
    );

-- 3.2 pengaduan
-- Mahasiswa/Dosen : SELECT & INSERT laporannya sendiri (status wajib Menunggu).
-- Petugas/Admin   : SELECT semua laporan, UPDATE status penanganan, & DELETE.
revoke all on table public.pengaduan from public, anon, authenticated;
grant select, insert, delete on table public.pengaduan to authenticated;
grant update (status) on table public.pengaduan to authenticated;

create policy "pengaduan_select_own_or_staff"
    on public.pengaduan
    for select
    to authenticated
    using (
        user_id = (select auth.uid())
        or public.current_user_role() = 'admin'
    );

create policy "pengaduan_insert_mahasiswa_dosen"
    on public.pengaduan
    for insert
    to authenticated
    with check (
        user_id = (select auth.uid())
        and public.current_user_role() in ('mahasiswa', 'dosen')
        and status = 'Menunggu'
    );

create policy "pengaduan_update_staff"
    on public.pengaduan
    for update
    to authenticated
    using (public.current_user_role() = 'admin')
    with check (public.current_user_role() = 'admin');

create policy "pengaduan_delete_staff"
    on public.pengaduan
    for delete
    to authenticated
    using (public.current_user_role() = 'admin');


-- ============================================================================
-- 4. STORAGE BUCKET "bukti-pengaduan" & STORAGE POLICIES
-- ----------------------------------------------------------------------------
-- - Foto JPG/PNG/WEBP, maksimal 2 MB (2.097.152 byte)
-- - Hanya pengguna login yang bisa upload ke folder <user_id>/...
-- - Siapa pun bisa melihat foto melalui URL publik bucket
-- - Pemilik foto / Petugas / Admin bisa menghapus foto
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'bukti-pengaduan',
    'bukti-pengaduan',
    true,
    2097152,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
    name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bukti_pengaduan_public_read" on storage.objects;
drop policy if exists "bukti_pengaduan_auth_upload" on storage.objects;
drop policy if exists "bukti_pengaduan_owner_staff_delete" on storage.objects;

create policy "bukti_pengaduan_public_read"
    on storage.objects
    for select
    to public
    using (bucket_id = 'bukti-pengaduan');

create policy "bukti_pengaduan_auth_upload"
    on storage.objects
    for insert
    to authenticated
    with check (
        bucket_id = 'bukti-pengaduan'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

create policy "bukti_pengaduan_owner_staff_delete"
    on storage.objects
    for delete
    to authenticated
    using (
        bucket_id = 'bukti-pengaduan'
        and (
            (storage.foldername(name))[1] = (select auth.uid())::text
            or public.current_user_role() = 'admin'
        )
    );


-- ============================================================================
-- 5. SEED AKUN RESMI
-- ----------------------------------------------------------------------------
-- Semua akun dibuat sudah terkonfirmasi (email_confirmed_at terisi) sehingga
-- bisa langsung login tanpa email verifikasi.
--
--   Peran          | Email                      | Kata sandi (ganti sebelum Run)
--   ---------------|----------------------------|------------------------------
--   Admin & Petugas| admin.portal@gmail.com     | GANTI_PASSWORD_ADMIN
--   Mahasiswa      | mahasiswa.portal@gmail.com | GANTI_PASSWORD_MAHASISWA
--   Dosen          | dosen.portal@gmail.com     | GANTI_PASSWORD_DOSEN
--
-- Catatan: menjalankan ulang file ini menyinkronkan kembali kata sandi akun
-- resmi ke nilai di atas. Segera ganti kata sandi setelah login pertama.
--
-- Tidak ada blok "exception when others" di sini: bila ada error, SQL Editor
-- akan menampilkannya secara terang-terangan agar bisa langsung diperbaiki.
-- ============================================================================
do $$
declare
    seed record;
    seed_user_id uuid;
    password_hash text;
begin
    for seed in
        select *
        from (values
            ('11111111-1111-4111-8111-111111111111'::uuid, 'Admin Portal',     'admin.portal@gmail.com',     'GANTI_PASSWORD_ADMIN',     'admin'),
            ('22222222-2222-4222-8222-222222222222'::uuid, 'Mahasiswa Contoh', 'mahasiswa.portal@gmail.com', 'GANTI_PASSWORD_MAHASISWA', 'mahasiswa'),
            ('33333333-3333-4333-8333-333333333333'::uuid, 'Dosen Contoh',     'dosen.portal@gmail.com',     'GANTI_PASSWORD_DOSEN',     'dosen')
        ) as seed_data(user_id, full_name, email, password, role)
    loop
        -- 1) Cari akun berdasarkan email (tanpa membedakan huruf besar/kecil).
        select auth_user.id
        into seed_user_id
        from auth.users as auth_user
        where lower(auth_user.email) = lower(seed.email)
        limit 1;

        password_hash := extensions.crypt(seed.password, extensions.gen_salt('bf', 10));

        -- 2) Buat akun baru atau sinkronkan akun yang sudah ada di auth.users.
        if seed_user_id is null then
            -- Pakai UUID tetap bila belum dipakai akun lain; jika UUID sudah
            -- dipakai oleh email berbeda, buat UUID baru agar tidak menimpa.
            if exists (select 1 from auth.users where id = seed.user_id) then
                seed_user_id := gen_random_uuid();
            else
                seed_user_id := seed.user_id;
            end if;

            insert into auth.users (
                instance_id,
                id,
                aud,
                role,
                email,
                encrypted_password,
                email_confirmed_at,
                raw_app_meta_data,
                raw_user_meta_data,
                created_at,
                updated_at,
                confirmation_token,
                recovery_token,
                email_change_token_new,
                email_change
            )
            values (
                '00000000-0000-0000-0000-000000000000'::uuid,
                seed_user_id,
                'authenticated',
                'authenticated',
                seed.email,
                password_hash,
                now(),
                jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
                jsonb_build_object('full_name', seed.full_name, 'role', seed.role),
                now(),
                now(),
                '',
                '',
                '',
                ''
            );
        else
            update auth.users
            set
                email = seed.email,
                encrypted_password = password_hash,
                email_confirmed_at = coalesce(email_confirmed_at, now()),
                confirmation_token = '',
                recovery_token = '',
                email_change_token_new = '',
                email_change = '',
                raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
                    || jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
                raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
                    || jsonb_build_object('full_name', seed.full_name, 'role', seed.role),
                updated_at = now()
            where id = seed_user_id;
        end if;

        -- 3) Pastikan identitas provider email tersedia (termasuk provider_id).
        update auth.identities
        set
            identity_data = jsonb_build_object(
                'sub', seed_user_id::text,
                'email', seed.email,
                'email_verified', true,
                'phone_verified', false
            ),
            updated_at = now()
        where user_id = seed_user_id
          and provider = 'email';

        if not found then
            insert into auth.identities (
                id,
                provider_id,
                user_id,
                identity_data,
                provider,
                last_sign_in_at,
                created_at,
                updated_at
            )
            values (
                gen_random_uuid(),
                seed_user_id::text,
                seed_user_id,
                jsonb_build_object(
                    'sub', seed_user_id::text,
                    'email', seed.email,
                    'email_verified', true,
                    'phone_verified', false
                ),
                'email',
                now(),
                now(),
                now()
            );
        end if;

        -- 4) Sinkronkan profil publik, termasuk peran resmi.
        insert into public.profiles (id, full_name, email, role)
        values (seed_user_id, seed.full_name, seed.email, seed.role)
        on conflict (id) do update
        set
            full_name = excluded.full_name,
            email = excluded.email,
            role = excluded.role;
    end loop;
end;
$$;

-- Verifikasi seed: harus tampil 4 baris dengan email_confirmed = true dan
-- identities = 1.
select
    p.role,
    p.email,
    p.full_name,
    (u.email_confirmed_at is not null) as email_confirmed,
    (
        select count(*)
        from auth.identities as i
        where i.user_id = u.id
          and i.provider = 'email'
    ) as identities
from public.profiles as p
join auth.users as u on u.id = p.id
where lower(p.email) in (
    'admin.portal@gmail.com',
    'mahasiswa.portal@gmail.com',
    'dosen.portal@gmail.com'
)
order by case p.role
    when 'admin' then 1
    when 'mahasiswa' then 2
    else 3
end;

-- Aktifkan Supabase Realtime untuk tabel public.pengaduan
do $$
begin
    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'pengaduan'
    ) then
        alter publication supabase_realtime add table public.pengaduan;
    end if;
end;
$$;

-- Minta PostgREST memuat ulang schema cache (RPC & kolom baru langsung tersedia).
notify pgrst, 'reload schema';
