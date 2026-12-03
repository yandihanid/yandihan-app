-- 0025_inventory_fnb.sql
--
-- Tujuan: Inventory & Stok Opname F&B (master bahan baku, resep/BOM,
-- kartu stok, dan sesi opname) di route /dashboard/inventory.
--
-- Gaya idempoten (mirip migrasi sebelumnya): hanya CREATE TABLE IF NOT EXISTS
-- dan ALTER ... ADD COLUMN IF NOT EXISTS. Tidak ada DROP TABLE, tidak ada
-- ALTER TYPE, dan tidak ada penambahan NOT NULL pada kolom yang sudah ada.
-- Jalankan di Supabase SQL Editor. Urutan: ... -> 0024 -> 0025.

-- =====================================================================
-- Tabel: ingredients (master bahan baku)
-- =====================================================================
create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null,
  unit text not null default 'pcs',
  current_qty numeric(14, 3) not null default 0,
  min_qty numeric(14, 3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ingredients add column if not exists unit text default 'pcs';
alter table public.ingredients add column if not exists current_qty numeric(14, 3) not null default 0;
alter table public.ingredients add column if not exists min_qty numeric(14, 3) not null default 0;

-- Satuan dasar F&B: gram, ml, pcs, ekor.
do $unit$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ingredients_unit_check'
  ) then
    alter table public.ingredients
      add constraint ingredients_unit_check
      check (unit in ('gram', 'ml', 'pcs', 'ekor'));
  end if;
end $unit$;

-- Stok tidak boleh negatif.
do $qty$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ingredients_current_qty_non_negative'
  ) then
    alter table public.ingredients
      add constraint ingredients_current_qty_non_negative
      check (current_qty >= 0) not valid;
  end if;
end $qty$;

do $minqty$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ingredients_min_qty_non_negative'
  ) then
    alter table public.ingredients
      add constraint ingredients_min_qty_non_negative
      check (min_qty >= 0) not valid;
  end if;
end $minqty$;

create index if not exists ingredients_store_id_idx on public.ingredients (store_id);

comment on table public.ingredients is 'Master bahan baku F&B; objek utama Stok Opname.';
comment on column public.ingredients.unit is 'Satuan dasar: gram, ml, pcs, ekor.';
comment on column public.ingredients.current_qty is 'Stok saat ini (satuan dasar).';
comment on column public.ingredients.min_qty is 'Batas minimum stok (peringatan stok menipis).';

-- =====================================================================
-- Tabel: product_recipes (resep / BOM: produk -> bahan baku)
-- =====================================================================
create table if not exists public.product_recipes (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  qty_per_portion numeric(14, 3) not null default 0,
  unit text not null default 'pcs',
  created_at timestamptz not null default now()
);

alter table public.product_recipes add column if not exists qty_per_portion numeric(14, 3) not null default 0;
alter table public.product_recipes add column if not exists unit text default 'pcs';

do $recipe_unit$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'product_recipes_unit_check'
  ) then
    alter table public.product_recipes
      add constraint product_recipes_unit_check
      check (unit in ('gram', 'ml', 'pcs', 'ekor'));
  end if;
end $recipe_unit$;

do $recipe_qty$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'product_recipes_qty_per_portion_non_negative'
  ) then
    alter table public.product_recipes
      add constraint product_recipes_qty_per_portion_non_negative
      check (qty_per_portion >= 0) not valid;
  end if;
end $recipe_qty$;

create unique index if not exists product_recipes_product_ingredient_key
  on public.product_recipes (product_id, ingredient_id);
create index if not exists product_recipes_store_id_idx on public.product_recipes (store_id);
create index if not exists product_recipes_ingredient_id_idx on public.product_recipes (ingredient_id);

comment on table public.product_recipes is 'Resep / BOM: takaran bahan baku per 1 porsi produk.';
comment on column public.product_recipes.qty_per_portion is 'Takaran bahan baku yang dibutuhkan untuk 1 porsi produk.';

-- =====================================================================
-- Tabel: stock_ledgers (kartu stok / mutasi bahan baku)
-- =====================================================================
create table if not exists public.stock_ledgers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  ref_type text not null default 'manual',
  ref_id uuid,
  type text not null,
  qty_change numeric(14, 3) not null default 0,
  qty_before numeric(14, 3) not null default 0,
  qty_after numeric(14, 3) not null default 0,
  reason_code text,
  notes text,
  created_at timestamptz not null default now()
);

do $ledger_type$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stock_ledgers_type_check'
  ) then
    alter table public.stock_ledgers
      add constraint stock_ledgers_type_check
      check (type in ('SALE', 'PURCHASE', 'WASTE', 'OPNAME_ADJUSTMENT'));
  end if;
end $ledger_type$;

do $ledger_ref$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stock_ledgers_ref_type_check'
  ) then
    alter table public.stock_ledgers
      add constraint stock_ledgers_ref_type_check
      check (ref_type in ('transaction', 'opname', 'manual'));
  end if;
end $ledger_ref$;

create index if not exists stock_ledgers_store_created_idx
  on public.stock_ledgers (store_id, created_at desc);
create index if not exists stock_ledgers_ingredient_idx
  on public.stock_ledgers (ingredient_id, created_at desc);
create index if not exists stock_ledgers_ref_idx
  on public.stock_ledgers (ref_type, ref_id);

comment on table public.stock_ledgers is 'Kartu stok bahan baku (append-only): SALE, PURCHASE, WASTE, OPNAME_ADJUSTMENT.';
comment on column public.stock_ledgers.type is 'SALE = penjualan, PURCHASE = pembelian, WASTE = busuk/rusak/tumpah, OPNAME_ADJUSTMENT = hasil opname.';

-- =====================================================================
-- Tabel: stock_opnames (sesi opname)
-- =====================================================================
create table if not exists public.stock_opnames (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  status text not null default 'DRAFT',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  notes text
);

do $opname_status$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stock_opnames_status_check'
  ) then
    alter table public.stock_opnames
      add constraint stock_opnames_status_check
      check (status in ('DRAFT', 'IN_PROGRESS', 'IN_REVIEW', 'APPROVED', 'CANCELLED'));
  end if;
end $opname_status$;

create index if not exists stock_opnames_store_status_idx
  on public.stock_opnames (store_id, status, created_at desc);

comment on table public.stock_opnames is 'Sesi Stok Opname F&B; state machine DRAFT -> IN_PROGRESS -> IN_REVIEW -> APPROVED (atau CANCELLED sebelum APPROVED).';

-- =====================================================================
-- Tabel: stock_opname_items (baris opname per bahan baku)
-- =====================================================================
create table if not exists public.stock_opname_items (
  id uuid primary key default gen_random_uuid(),
  opname_id uuid not null references public.stock_opnames (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  system_qty numeric(14, 3) not null default 0,
  physical_qty numeric(14, 3) not null default 0,
  waste_qty numeric(14, 3) not null default 0,
  variance_qty numeric(14, 3) generated always as (physical_qty - system_qty) stored,
  reason_code text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists stock_opname_items_opname_ingredient_key
  on public.stock_opname_items (opname_id, ingredient_id);
create index if not exists stock_opname_items_opname_idx on public.stock_opname_items (opname_id);

comment on table public.stock_opname_items is 'Baris opname per bahan baku; system_qty = snapshot, physical_qty = hitung fisik, waste_qty = rusak/basi/tumpah.';
comment on column public.stock_opname_items.variance_qty is 'physical_qty - system_qty, dihitung otomatis.';

-- =====================================================================
-- Perubahan: products.stock_mode
-- =====================================================================
alter table public.products add column if not exists stock_mode text default 'DIRECT';

do $stock_mode$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_stock_mode_check'
  ) then
    alter table public.products
      add constraint products_stock_mode_check
      check (stock_mode in ('DIRECT', 'RECIPE'));
  end if;
end $stock_mode$;

create index if not exists products_stock_mode_idx on public.products (store_id, stock_mode);

comment on column public.products.stock_mode is 'DIRECT = stok langsung pada produk; RECIPE = otomatis dari resep/bahan baku.';

-- =====================================================================
-- RLS: semua tabel baru diaktifkan, pakai helper owns_store() yang sudah ada
-- (0002). Pemilik toko yang login = yang boleh kelola data tokonya.
-- =====================================================================

alter table public.ingredients enable row level security;
drop policy if exists "ingredients_owner_all" on public.ingredients;
create policy "ingredients_owner_all" on public.ingredients
  for all to authenticated
  using (public.owns_store(store_id))
  with check (public.owns_store(store_id));

alter table public.product_recipes enable row level security;
drop policy if exists "product_recipes_owner_all" on public.product_recipes;
create policy "product_recipes_owner_all" on public.product_recipes
  for all to authenticated
  using (public.owns_store(store_id))
  with check (public.owns_store(store_id));

alter table public.stock_ledgers enable row level security;
drop policy if exists "stock_ledgers_owner_select" on public.stock_ledgers;
create policy "stock_ledgers_owner_select" on public.stock_ledgers
  for select to authenticated
  using (public.owns_store(store_id));
-- Pemilik boleh INSERT lewat server action; service_role pakai RPC untuk
-- posting otomatis (opname approval, pelaporan stok penjualan).
drop policy if exists "stock_ledgers_owner_insert" on public.stock_ledgers;
create policy "stock_ledgers_owner_insert" on public.stock_ledgers
  for insert to authenticated
  with check (public.owns_store(store_id));

alter table public.stock_opnames enable row level security;
drop policy if exists "stock_opnames_owner_all" on public.stock_opnames;
create policy "stock_opnames_owner_all" on public.stock_opnames
  for all to authenticated
  using (public.owns_store(store_id))
  with check (public.owns_store(store_id));

alter table public.stock_opname_items enable row level security;
drop policy if exists "stock_opname_items_owner_all" on public.stock_opname_items;
create policy "stock_opname_items_owner_all" on public.stock_opname_items
  for all to authenticated
  using (
    exists (
      select 1 from public.stock_opnames o
      where o.id = stock_opname_items.opname_id
        and public.owns_store(o.store_id)
    )
  )
  with check (
    exists (
      select 1 from public.stock_opnames o
      where o.id = stock_opname_items.opname_id
        and public.owns_store(o.store_id)
    )
  );

-- service_role (RPC) memang masih melewati RLS; grant diperlukan supaya
-- fungsi approval dan retur transaksi bisa menulis dari server.
grant all on public.ingredients to service_role;
grant all on public.product_recipes to service_role;
grant all on public.stock_ledgers to service_role;
grant all on public.stock_opnames to service_role;
grant all on public.stock_opname_items to service_role;

-- =====================================================================
-- Verifikasi cepat (jalankan manual, tidak wajib)
-- =====================================================================
-- select relname, relrowsecurity
-- from pg_class
-- where relnamespace = 'public'::regnamespace
--   and relname in ('ingredients', 'product_recipes', 'stock_ledgers',
--                   'stock_opnames', 'stock_opname_items');
