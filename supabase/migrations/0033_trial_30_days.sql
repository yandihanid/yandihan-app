-- 0033_trial_30_days.sql
--
-- Tier FREE diubah menjadi PAKET UJI COBA 30 HARI.
--
-- Keputusan produk: toko baru tidak lagi mendapat tier gratis selamanya.
-- Selama 30 hari pertama toko mendapat semua fitur PRO (kasir tanpa batas,
-- loyalitas, laporan lanjutan, add-on On the Table). Setelah 30 hari ia turun
-- ke batas FREE yang lama (1 kasir, fitur premium terkunci) dan diarahkan
-- berlangganan.
--
-- Kenapa tetap memakai subscription_tier = 'PRO' selama uji coba, bukan tier
-- baru 'TRIAL': seluruh RPC (submit_transaction, laporan, loyalitas) menghitung
-- hak akses dari `subscription_tier = 'PRO' AND subscription_end_date > now()`.
-- Menambah tier baru berarti mengubah semua RPC itu. Penanda uji coba cukup
-- satu kolom baru, `trial_ends_at`, yang dipakai UI untuk label & hitung hari.
--
-- Saat pembayaran pertama diterapkan (consume_subscription_order), aplikasi
-- mengosongkan trial_ends_at sehingga toko tidak lagi dilabeli uji coba.
--
-- URUTAN: jalankan setelah 0032.

-- 1. Penanda uji coba.
alter table public.stores
  add column if not exists trial_ends_at timestamptz;

-- 2. Toko baru otomatis mendapat 30 hari uji coba walau insert tidak
--    menyebutkan kolomnya (mis. dibuat manual lewat dashboard Supabase).
--    Nilai ini juga eksplisit diisi oleh app/dashboard/settings/actions.js.
alter table public.stores
  alter column subscription_tier set default 'PRO';

alter table public.stores
  alter column subscription_end_date set default (now() + interval '30 days');

alter table public.stores
  alter column trial_ends_at set default (now() + interval '30 days');

-- 3. Backfill toko lama: yang masih FREE atau PRO-nya sudah kedaluwarsa
--    mendapat uji coba 30 hari MULAI SEKARANG. Toko PRO yang masih aktif
--    (berbayar) tidak disentuh. `trial_ends_at is null` membuat migrasi ini
--    aman dijalankan ulang: toko yang uji cobanya sudah pernah berjalan tidak
--    mendapat trial kedua.
update public.stores
set subscription_tier = 'PRO',
    subscription_end_date = now() + interval '30 days',
    trial_ends_at = now() + interval '30 days',
    updated_at = now()
where trial_ends_at is null
  and (
    subscription_tier is distinct from 'PRO'
    or (subscription_end_date is not null and subscription_end_date <= now())
  );

create index if not exists stores_trial_ends_at_idx
  on public.stores (trial_ends_at)
  where trial_ends_at is not null;
