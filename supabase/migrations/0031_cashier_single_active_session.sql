-- 0031_cashier_single_active_session.sql
--
-- Satu akun kasir hanya boleh punya SATU sesi aktif dalam satu waktu.
-- Login kasir sekarang membawa device_id perangkat (UUID yang dibuat
-- client dan disimpan di localStorage perangkat itu):
--
--   * Login dari perangkat yang sama dengan sesi aktif -> sesi lama
--     perangkat itu diganti (re-login biasa, misalnya cookie kedaluwarsa).
--   * Login dari perangkat BERBEDA saat sesi aktif masih hidup -> DITOLAK
--     (HTTP 409) sampai perangkat lama logout. Logout menghapus baris
--     sesi, jadi slot langsung bebas untuk perangkat berikutnya.
--
-- device_id TIDAK disimpan di cashiers.device_id (kolom legacy 0001 yang
-- tidak dipakai lagi); identitas perangkat melekat pada baris SESI, karena
-- yang dibatasi adalah sesi aktif, bukan akunnya selamanya.
--
-- URUTAN: jalankan setelah 0030. Baris sesi kedaluwarsa dibersihkan dulu,
-- lalu untuk kasir yang terlanjur punya beberapa sesi aktif hanya sesi
-- TERBARU yang dipertahankan -- perangkat lain dengan cookie lama akan
-- diminta login kembali, sesuai aturan satu perangkat.
--
-- CATATAN: unique index di bawah tidak memakai predicate expires_at
-- (now() tidak immutable sehingga tidak sah untuk partial index).
-- Kedaluwarsa ditangani createCashierSession() di aplikasi: baris
-- kedaluwarsa dihapus sebelum pemeriksaan/insert sesi baru.

alter table public.cashier_sessions
  add column if not exists device_id text;

comment on column public.cashier_sessions.device_id is
  'UUID perangkat (browser) tempat sesi ini dibuat. Dipakai menegakkan satu sesi aktif per kasir.';

-- 1. Sesi kedaluwarsa tidak boleh menghalangi unique index di bawah.
delete from public.cashier_sessions
where expires_at <= now();

-- 2. Sisakan maksimal satu sesi aktif per kasir: yang terbaru.
delete from public.cashier_sessions a
using public.cashier_sessions b
where a.cashier_id = b.cashier_id
  and (
    a.created_at < b.created_at
    or (a.created_at = b.created_at and a.token_hash < b.token_hash)
  );

-- 3. Satu baris sesi aktif per akun kasir, ditegakkan database juga untuk
--    jalur yang melewati pemeriksaan aplikasi (mis. dua login bersamaan).
create unique index if not exists cashier_sessions_one_active_per_cashier
  on public.cashier_sessions (cashier_id);
