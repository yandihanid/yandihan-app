-- 0028_on_table_addon_expiry.sql
--
-- Tujuan: memberi masa aktif pada add-on On the Table.
--
-- Sebelumnya pembelian add-on hanya menyalakan `stores.on_table_enabled` dan
-- tidak pernah mematikannya. Padahal harga add-on dijual per bulan, jadi satu
-- pembayaran Rp50.000 bisa dipakai selamanya.
--
-- Aturan:
--   * Pembelian add-on mengisi `on_table_until` = 30 hari dari tanggal yang
--     lebih akhir antara sekarang dan sisa masa aktif.
--   * `on_table_until` NULL + `on_table_enabled` true = toko lama yang sudah
--     aktif sebelum kolom ini ada. Mereka dibiarkan aktif tanpa batas
--     (grandfathered), bukan langsung dikunci.
--   * `on_table_until` yang sudah lewat membuat hasOnTableFeature() bernilai
--     false. Kolom `on_table_enabled` tidak diubah agar pembelian berikutnya
--     hanya perlu memperpanjang tanggalnya.

alter table public.stores
  add column if not exists on_table_until timestamptz;

comment on column public.stores.on_table_until is
  'Akhir masa aktif add-on On the Table. NULL + on_table_enabled true = akses lama tanpa batas.';
