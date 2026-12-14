-- 0034_inventory_addon.sql
--
-- Tujuan: menjadikan Inventory Gudang (bahan baku, resep, kartu stok, dan
-- stok opname di /dashboard/inventory) sebagai add-on berbayar yang punya
-- masa aktif, sama seperti add-on On the Table.
--
-- Aturan:
--   * Pembelian add-on mengisi `inventory_until` = 30 hari dari tanggal yang
--     lebih akhir antara sekarang dan sisa masa aktif.
--   * `inventory_until` NULL + `inventory_enabled` true = akses grandfathered
--     (mis. toko yang diaktifkan manual lewat dashboard Supabase).
--   * `inventory_until` yang sudah lewat membuat hasInventoryFeature() bernilai
--     false. `inventory_enabled` tidak dimatikan agar pembelian berikutnya
--     hanya perlu memperpanjang tanggalnya.
--   * Add-on tetap mensyaratkan langganan PRO aktif; pemeriksaannya ada di
--     lib/plan.js (isPro + inventory_until).
--
-- URUTAN: jalankan setelah 0033.

alter table public.stores
  add column if not exists inventory_enabled boolean not null default false;

alter table public.stores
  add column if not exists inventory_until timestamptz;

comment on column public.stores.inventory_enabled is
  'Add-on Inventory Gudang pernah/aktif dibeli. Pemeriksaan akhir tetap memakai inventory_until + PRO aktif.';

comment on column public.stores.inventory_until is
  'Akhir masa aktif add-on Inventory Gudang. NULL + inventory_enabled true = akses lama tanpa batas.';

create index if not exists stores_inventory_until_idx
  on public.stores (inventory_until)
  where inventory_until is not null;
