-- 0032_table_order_promo.sql
--
-- Promo produk sekarang juga bisa dipakai di On the Table (order pelanggan
-- dari QR meja):
--
--   * promo_id        -> promo yang dipilih pelanggan (dihitung server).
--   * promo_discount  -> potongan rupiah yang sudah dimasukkan ke `amount`
--                        pesanan, supaya invoice Xendit dan nominal yang
--                        dibayar pelanggan sama dengan potongan promo.
--   * customer_phone  -> nomor HP pelanggan. submit_transaction() selalu
--                        mensyaratkan nomor HP untuk promo (promo_usages
--                        memakai phone NOT NULL sebagai identitas kuota),
--                        jadi nomor ini diteruskan saat settlement.
--
-- Settlement (lib/tableOrderFlow.js) meneruskan promo_id + customer_phone
-- ke submit_transaction(), yang tetap satu-satunya penulis transaksi,
-- stok, dan konsumsi kuota promo. finalize_table_order_settlement()
-- (0029) tidak berubah: nominal transaksi tetap disamakan dengan yang
-- dibayar pelanggan lewat `amount` pesanan.
--
-- URUTAN: jalankan setelah 0031.

alter table public.table_orders
  add column if not exists promo_id uuid references public.promos (id) on delete set null;

alter table public.table_orders
  add column if not exists promo_discount numeric not null default 0;

alter table public.table_orders
  add column if not exists customer_phone text;

create index if not exists table_orders_promo_id_idx
  on public.table_orders (promo_id)
  where promo_id is not null;
