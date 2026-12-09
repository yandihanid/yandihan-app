-- 0027_inventory_fnb_fix.sql
--
-- Tujuan: MEMPERBAIKI integrasi inventory dengan penjualan.
--
-- Latar belakang (bug pada 0026):
--   0026 membuat ulang public.submit_transaction dengan signature LAMA
--   (p_token text, ...). Aplikasi sejak migrasi 0013 memanggil versi
--   p_cashier_id uuid. Karena "create or replace" tidak mengubah signature,
--   PostgreSQL membuat OVERLOAD BARU yang tidak pernah dipanggil aplikasi.
--   Akibatnya potong stok RECIPE tidak pernah berjalan saat ada penjualan.
--
-- Migrasi ini:
--   1. Menulis ulang public.submit_transaction(p_cashier_id uuid, ...) yang
--      BENAR-BENAR dipakai aplikasi, dengan seluruh logika 0013 dipertahankan
--      (kunci store/kasir, idempotensi, nomor antrean, loyalitas, dsb) dan
--      hanya menambahkan percabangan stok DIRECT vs RECIPE.
--   2. Memperbaiki approve_stock_opname(): lock dokumen + validasi reason_code.
--   3. Memperbaiki restore_transaction_stock(): lock transaksi + membuang
--      penulisan ledger yang memakai product_id sebagai ingredient_id
--      (melanggar foreign key dan membuat retur gagal total).
--
-- Gaya idempoten: create or replace function. Tidak ada DROP TABLE.
-- Jalankan setelah 0025 dan 0026.

-- =====================================================================
-- Tabel pendukung: transaction_refunds (idempoten, sama seperti 0026).
-- Disertakan lagi di sini supaya 0027 tetap aman walau 0026 terlewat.
-- =====================================================================
create table if not exists public.transaction_refunds (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  refunded_at timestamptz not null default now(),
  refunded_by uuid references auth.users (id) on delete set null,
  reason text,
  notes text
);

create unique index if not exists transaction_refunds_transaction_id_key
  on public.transaction_refunds (transaction_id);
create index if not exists transaction_refunds_store_idx
  on public.transaction_refunds (store_id, refunded_at desc);

alter table public.transaction_refunds enable row level security;
drop policy if exists "transaction_refunds_owner_all" on public.transaction_refunds;
create policy "transaction_refunds_owner_all" on public.transaction_refunds
  for all to authenticated
  using (public.owns_store(store_id))
  with check (public.owns_store(store_id));

grant all on public.transaction_refunds to service_role;

comment on table public.transaction_refunds is 'Catatan retur/void transaksi penjualan (stok dikembalikan).';

-- =====================================================================
-- Tambah tipe ledger REFUND untuk mutasi pengembalian stok.
-- Idempoten: constraint lama dilepas lalu dibuat ulang dengan nilai baru.
-- =====================================================================
do $ledger_type_refund$
begin
  if exists (
    select 1 from pg_constraint where conname = 'stock_ledgers_type_check'
  ) then
    alter table public.stock_ledgers drop constraint stock_ledgers_type_check;
  end if;

  alter table public.stock_ledgers
    add constraint stock_ledgers_type_check
    check (type in ('SALE', 'PURCHASE', 'WASTE', 'OPNAME_ADJUSTMENT', 'REFUND'));
end $ledger_type_refund$;

-- =====================================================================
-- Fungsi: submit_transaction() — signature yang dipakai aplikasi.
--
-- Stok:
--   * Produk TANPA resep  -> kurangi products.stock (MODE DIRECT).
--   * Produk DENGAN resep -> kurangi ingredients.current_qty sebesar
--     qty_per_portion x qty terjual dan tulis stock_ledgers tipe SALE
--     (MODE RECIPE). products.stock TIDAK dikurangi.
-- Semua dalam satu transaksi DB dengan insert transaksi: gagal = rollback.
-- =====================================================================
create or replace function public.submit_transaction(
  p_cashier_id uuid,
  p_items jsonb,
  p_payment_method text,
  p_cash_received numeric default null,
  p_buyer_name text default null,
  p_customer_phone text default null,
  p_client_tx_id uuid default null,
  p_receipt_url text default null,
  p_promo_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row record;
  v_flat jsonb;
  v_resolved jsonb;
  v_ids uuid[];
  v_found integer;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_percent integer := 0;
  v_total numeric := 0;
  v_cash numeric;
  v_change numeric;
  v_status text;
  v_name_str text;
  v_detail text;
  v_stock_left integer;
  v_is_pro boolean;
  v_loyalty boolean;
  v_threshold integer;
  v_configured integer;
  v_visits integer := 0;
  v_customer public.customers;
  v_phone text;
  v_buyer text;
  v_tx_id uuid;
  v_queue_number integer;
  v_base_ids jsonb;
  v_rows integer;
  v_distinct integer;
  v_existing record;
  v_constraint text;
  v_cashier_id uuid;
  v_store_id uuid;
  v_promo public.promos;
  v_promo_discount numeric := 0;
  v_promo_subtotal numeric := 0;
  v_usage_count integer;
begin
  select c.id, c.store_id
    into v_cashier_id, v_store_id
  from public.cashiers c
  where c.id = p_cashier_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_token');
  end if;

  -- Kunci store lalu kasir dalam urutan yang sama untuk semua submit.
  select v_cashier_id as cashier_id, s.id as store_id,
         s.subscription_tier, s.subscription_end_date,
         s.pelanggan_enabled, s.visit_threshold, s.discount_percent,
         s.waiting_list_enabled, s.require_sub_product,
         s.require_customer_name, s.receipt_required
    into v_row
  from public.stores s
  where s.id = v_store_id
  for share;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_token');
  end if;

  perform 1
  from public.cashiers c
  where c.id = v_cashier_id
    and c.store_id = v_store_id
  for share;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_token');
  end if;

  if p_client_tx_id is not null then
    -- Serialisasikan retry ID yang sama sebelum lookup pertama.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('submit_transaction'),
      pg_catalog.hashtext(p_client_tx_id::text)
    );

    select t.id, t.store_id, t.amount, t.original_amount,
           t.discount_percent, t.cash_received, t.change_amount,
           t.status, t.product_name, t.queue_number
    into v_existing
    from public.transactions t
    where t.client_tx_id = p_client_tx_id
    limit 1;

    if found then
      if v_existing.store_id <> v_row.store_id then
        return jsonb_build_object('ok', false, 'error_code', 'client_tx_id_conflict');
      end if;
      return jsonb_build_object(
        'ok', true, 'idempotent', true,
        'transaction_id', v_existing.id,
        'subtotal', coalesce(v_existing.original_amount, v_existing.amount),
        'discount_percent', coalesce(v_existing.discount_percent, 0),
        'discount', greatest(coalesce(v_existing.original_amount, v_existing.amount) - v_existing.amount, 0),
        'promo_discount', 0,
        'total', v_existing.amount,
        'cash_received', v_existing.cash_received,
        'change_amount', v_existing.change_amount,
        'status', v_existing.status,
        'queue_number', v_existing.queue_number,
        'product_name', v_existing.product_name
      );
    end if;
  end if;

  if p_payment_method is null or p_payment_method not in ('CASH', 'QRIS/TF') then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_payment_method');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'error_code', 'empty_items');
  end if;
  if jsonb_array_length(p_items) > 50 then
    return jsonb_build_object('ok', false, 'error_code', 'too_many_items');
  end if;

  with lines as (
    select l.ord::int as line_index, l.value as val
    from jsonb_array_elements(p_items) with ordinality as l(value, ord)
  ),
  subs as (
    select ln.line_index, s.ord::int as sub_index, s.value as val
    from lines ln
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(ln.val->'subs') = 'array'
        then ln.val->'subs' else '[]'::jsonb end
    ) with ordinality as s(value, ord)
  )
  select coalesce(
    jsonb_agg(jsonb_build_object(
      'line_index', f.line_index, 'sub_index', f.sub_index,
      'product_id', f.pid, 'qty', f.q
    ) order by f.line_index, f.sub_index), '[]'::jsonb
  )
  into v_flat
  from (
    select line_index, 0 as sub_index, val->>'product_id' as pid,
           val->>'qty' as q from lines
    union all
    select line_index, sub_index, val->>'product_id', val->>'qty' from subs
  ) f;

  if jsonb_array_length(v_flat) > 200 then
    return jsonb_build_object('ok', false, 'error_code', 'too_many_items');
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_flat) e
    where coalesce(e->>'product_id', '') !~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    return jsonb_build_object('ok', false, 'error_code', 'bad_item');
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_flat) e
    where case
      when coalesce(e->>'qty', '') ~ '^[0-9]{1,3}$'
        then (e->>'qty')::int < 1
      else true
    end
  ) then
    return jsonb_build_object('ok', false, 'error_code', 'bad_qty');
  end if;

  if coalesce(v_row.require_sub_product, false) and exists (
    select 1 from jsonb_array_elements(v_flat) e
    where (e->>'sub_index')::int = 0
      and not exists (
        select 1 from jsonb_array_elements(v_flat) e2
        where (e2->>'line_index')::int = (e->>'line_index')::int
          and (e2->>'sub_index')::int > 0
      )
  ) then
    return jsonb_build_object('ok', false, 'error_code', 'sub_product_required');
  end if;

  v_buyer := nullif(btrim(coalesce(p_buyer_name, '')), '');
  if coalesce(v_row.require_customer_name, false) and v_buyer is null then
    return jsonb_build_object('ok', false, 'error_code', 'customer_name_required');
  end if;

  if p_payment_method = 'QRIS/TF'
     and coalesce(v_row.receipt_required, true)
     and p_receipt_url is null then
    return jsonb_build_object('ok', false, 'error_code', 'receipt_required');
  end if;

  select array_agg(distinct (e->>'product_id')::uuid)
  into v_ids
  from jsonb_array_elements(v_flat) e;

  -- Resolve data katalog dari row yang sudah terkunci.
  with locked_products as materialized (
    select p.id, p.name, p.price, p.stock, p.is_sub_product
    from public.products p
    where p.store_id = v_row.store_id
      and p.id = any(v_ids)
    order by p.id
    for update
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'line_index', (e->>'line_index')::int,
           'sub_index', (e->>'sub_index')::int,
           'product_id', p.id, 'name', p.name, 'price', p.price,
           'stock', p.stock, 'qty', (e->>'qty')::int,
           'is_sub_product', p.is_sub_product
         ) order by (e->>'line_index')::int, (e->>'sub_index')::int), '[]'::jsonb),
         count(*)
  into v_resolved, v_found
  from jsonb_array_elements(v_flat) e
  join locked_products p on p.id = (e->>'product_id')::uuid;

  if coalesce(v_found, 0) <> jsonb_array_length(v_flat) then
    return jsonb_build_object('ok', false, 'error_code', 'product_unavailable');
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_resolved) e
    where (e->>'sub_index')::int = 0
      and coalesce((e->>'is_sub_product')::boolean, false)
  ) then
    return jsonb_build_object('ok', false, 'error_code', 'sub_product_as_main');
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_resolved) e
    where (e->>'sub_index')::int > 0
      and not coalesce((e->>'is_sub_product')::boolean, false)
  ) then
    return jsonb_build_object('ok', false, 'error_code', 'main_product_as_sub');
  end if;

  -- ---------------------------------------------------- stok produk DIRECT
  -- Hanya produk yang TIDAK punya resep yang dicek/dikurangi products.stock.
  -- Produk RECIPE dicek dari ketersediaan bahan baku di bagian berikutnya.
  select p.name, p.stock
  into v_detail, v_stock_left
  from (
    select (x->>'product_id')::uuid as pid, sum((x->>'qty')::int) as need
    from jsonb_array_elements(v_resolved) x
    group by 1
  ) n
  join public.products p on p.id = n.pid and p.store_id = v_row.store_id
  where not exists (
      select 1 from public.product_recipes r
      where r.product_id = n.pid and r.store_id = v_row.store_id
    )
    and p.stock < n.need
  order by p.name
  limit 1;

  if v_detail is not null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'insufficient_stock',
      'detail', v_detail, 'stock_left', v_stock_left
    );
  end if;

  -- ------------------------------------------------ cek stok RECIPE
  -- Kunci bahan baku dengan urutan id deterministik agar tidak deadlock, lalu
  -- cek ketersediaan SEBELUM transaksi/stok ditulis. Dengan begitu semua
  -- early-return di atas tidak pernah meninggalkan perubahan sebagian.
  perform 1
  from public.ingredients i
  where i.id = any (
    select r.ingredient_id
    from public.product_recipes r
    join (
      select (e->>'product_id')::uuid as pid, sum((e->>'qty')::int) as product_qty
      from jsonb_array_elements(v_resolved) e
      group by 1
    ) rl on rl.pid = r.product_id
    where r.store_id = v_row.store_id
  )
  order by i.id
  for update;

  select i.name, i.current_qty::int
  into v_detail, v_stock_left
  from public.product_recipes r
  join public.ingredients i on i.id = r.ingredient_id
  join (
    select (e->>'product_id')::uuid as pid, sum((e->>'qty')::int) as product_qty
    from jsonb_array_elements(v_resolved) e
    group by 1
  ) rl on rl.pid = r.product_id
  where r.store_id = v_row.store_id
    and i.store_id = r.store_id
    and i.current_qty < r.qty_per_portion * rl.product_qty
  order by i.name
  limit 1;

  if v_detail is not null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'insufficient_stock',
      'detail', v_detail, 'stock_left', v_stock_left
    );
  end if;

  select round(coalesce(sum((e->>'price')::numeric * (e->>'qty')::int), 0))
  into v_subtotal
  from jsonb_array_elements(v_resolved) e;

  if v_subtotal <= 0 then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_total');
  end if;

  select string_agg(x.txt, ', ' order by x.line_index)
  into v_name_str
  from (
    select (e->>'line_index')::int as line_index,
           (e->>'qty') || 'x ' || (e->>'name') ||
           coalesce(' + ' || (
             select string_agg((s->>'qty') || 'x ' || (s->>'name'), ' + '
                               order by (s->>'sub_index')::int)
             from jsonb_array_elements(v_resolved) s
             where (s->>'line_index')::int = (e->>'line_index')::int
               and (s->>'sub_index')::int > 0
           ), '') as txt
    from jsonb_array_elements(v_resolved) e
    where (e->>'sub_index')::int = 0
  ) x;

  v_is_pro := v_row.subscription_tier = 'PRO'
    and (v_row.subscription_end_date is null or v_row.subscription_end_date > now());
  v_loyalty := coalesce(v_row.pelanggan_enabled, false) and v_is_pro;
  v_threshold := greatest(1, coalesce(v_row.visit_threshold, 5));
  v_configured := least(100, greatest(0, coalesce(v_row.discount_percent, 10)));

  v_phone := nullif(btrim(coalesce(p_customer_phone, '')), '');
  if v_phone is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(v_row.store_id::text),
      pg_catalog.hashtext(v_phone)
    );

    select c.* into v_customer
    from public.customers c
    where c.store_id = v_row.store_id and c.phone = v_phone
    limit 1
    for update;
    v_visits := greatest(0, coalesce(v_customer.visit_count, 0));
  end if;

  if v_loyalty and v_visits >= v_threshold and v_configured > 0 then
    v_percent := v_configured;
  else
    v_percent := 0;
  end if;

  v_discount := least(v_subtotal, round(v_subtotal * v_percent / 100.0));
  v_total := greatest(0, v_subtotal - v_discount);

  -- ------------------------------------------------------------------
  -- Promo: validasi + hitung diskon DI SINI. Konsumsi kuota dilakukan di
  -- dalam blok insert transaksi di bawah (subtransaksi yang sama), supaya
  -- jalur return sesudah titik ini (cash_insufficient, retry idempoten,
  -- konflik clientTxId) tidak pernah menyisakan increment.
  -- Retry idempoten (clientTxId yang sama) sudah di-handle di atas
  -- (early return), jadi tidak ada konsumsi ganda.
  -- ------------------------------------------------------------------
  if p_promo_id is not null then
    if v_phone is null then
      return jsonb_build_object(
        'ok', false, 'error_code', 'promo_phone_required',
        'detail', 'Nomor HP wajib diisi untuk menggunakan promo.'
      );
    end if;

    select * into v_promo
    from public.promos p
    where p.id = p_promo_id and p.store_id = v_row.store_id
      and p.is_active
      and (p.starts_at is null or p.starts_at <= now())
      and (p.ends_at is null or p.ends_at >= now())
    for update;

    if not found then
      return jsonb_build_object(
        'ok', false, 'error_code', 'promo_invalid',
        'detail', 'Promo tidak ditemukan, tidak aktif, atau sudah berakhir.'
      );
    end if;

    -- Cek kuota SEBELUM ada penulisan apa pun: jalur return di titik ini
    -- (dan cash_insufficient di bawah) tidak menyisakan increment.
    -- Baris promo dikunci FOR UPDATE di atas, sehingga dua submit paralel
    -- untuk promo yang sama terserialisasi dan tidak bisa sama-sama lolos
    -- cek ini lalu menembus batas. Increment sendiri dilakukan di dalam
    -- blok insert transaksi (di bawah).
    if v_promo.usage_limit_per_phone is not null then
      select coalesce(u.usage_count, 0)
      into v_usage_count
      from public.promo_usages u
      where u.promo_id = p_promo_id and u.phone = v_phone;

      if coalesce(v_usage_count, 0) >= v_promo.usage_limit_per_phone then
        return jsonb_build_object(
          'ok', false, 'error_code', 'promo_quota_exhausted',
          'detail', 'Batas penggunaan promo tercapai untuk nomor ini.'
        );
      end if;
    end if;

    -- Hitung promo discount berdasarkan type & product_ids.
    -- fixed_price: harga total promo untuk produk terkait (jika keranjang
    --   hanya berisi produk promo, total menjadi fixed price; jika subset,
    --   diskon = sum(prices of promo items) - value).
    -- percent_discount: value% dari subtotal produk promo.
    if v_promo.type = 'percent_discount' then
      select round(coalesce(sum((e->>'price')::numeric * (e->>'qty')::int), 0) * v_promo.value / 100.0)
      into v_promo_discount
      from jsonb_array_elements(v_resolved) e
      where (e->>'product_id')::uuid = any (v_promo.product_ids);

      v_promo_discount := least(v_total, coalesce(v_promo_discount, 0));
    elsif v_promo.type = 'fixed_price' then
      -- Diskon = subtotal produk promo - fixed_price value. Jika value lebih
      -- besar dari subtotal promo, diskon dibatasi ke subtotal promo.
      select coalesce(sum((e->>'price')::numeric * (e->>'qty')::int), 0)
      into v_promo_subtotal
      from jsonb_array_elements(v_resolved) e
      where (e->>'product_id')::uuid = any (v_promo.product_ids);

      v_promo_discount := greatest(0, coalesce(v_promo_subtotal, 0) - v_promo.value);
      v_promo_discount := least(v_total, v_promo_discount);
    end if;

    v_total := greatest(0, v_total - v_promo_discount);
  end if;

  if p_payment_method = 'CASH' then
    if p_cash_received is null then
      v_cash := v_total;
    else
      v_cash := p_cash_received;
      if v_cash < v_total then
        return jsonb_build_object(
          'ok', false, 'error_code', 'cash_insufficient', 'total', v_total
        );
      end if;
    end if;
    v_change := v_cash - v_total;
  end if;

  v_status := case when coalesce(v_row.waiting_list_enabled, false)
    then 'pending' else 'completed' end;

  begin
    -- Konsumsi kuota promo di dalam subtransaksi yang sama dengan insert
    -- transaksi: bila insert transaksi melempar unique_violation (retry
    -- idempoten paralel / konflik clientTxId), subtransaksi roll back
    -- termasuk increment ini, jadi promo tidak pernah terhitung dua kali
    -- untuk satu transaksi. Kuota sudah dicek di atas di bawah kunci promo.
    if p_promo_id is not null then
      insert into public.promo_usages (promo_id, store_id, phone, usage_count)
      values (p_promo_id, v_row.store_id, v_phone, 1)
      on conflict (promo_id, phone) do update
        set usage_count = public.promo_usages.usage_count + 1,
            updated_at = now();
    end if;

    insert into public.transactions (
      store_id, cashier_id, amount, original_amount, discount_percent,
      product_name, payment_method, receipt_url, cash_received, change_amount,
      status, buyer_name, customer_name, customer_phone, client_tx_id
    ) values (
      v_row.store_id, v_row.cashier_id, v_total, v_subtotal, v_percent,
      v_name_str, p_payment_method, p_receipt_url, v_cash, v_change,
      v_status, v_buyer,
      case when v_phone is not null then coalesce(v_buyer, v_customer.name) else null end,
      v_phone, p_client_tx_id
    )
    returning id, queue_number into v_tx_id, v_queue_number;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if p_client_tx_id is null or v_constraint <> 'transactions_client_tx_id_key' then
      raise;
    end if;

    select t.id, t.store_id, t.amount, t.original_amount,
           t.discount_percent, t.cash_received, t.change_amount,
           t.status, t.product_name, t.queue_number
    into v_existing
    from public.transactions t
    where t.client_tx_id = p_client_tx_id
    limit 1;

    if not found then raise; end if;
    if v_existing.store_id <> v_row.store_id then
      return jsonb_build_object('ok', false, 'error_code', 'client_tx_id_conflict');
    end if;

    return jsonb_build_object(
      'ok', true, 'idempotent', true,
      'transaction_id', v_existing.id,
      'subtotal', coalesce(v_existing.original_amount, v_existing.amount),
      'discount_percent', coalesce(v_existing.discount_percent, 0),
      'discount', greatest(coalesce(v_existing.original_amount, v_existing.amount) - v_existing.amount, 0),
      'promo_discount', 0,
      'total', v_existing.amount,
      'cash_received', v_existing.cash_received,
      'change_amount', v_existing.change_amount,
      'status', v_existing.status,
      'queue_number', v_existing.queue_number,
      'product_name', v_existing.product_name
    );
  end;

  with ins as (
    insert into public.transaction_items (
      transaction_id, product_id, name, unit_price, qty,
      line_total, line_index, sub_index
    )
    select v_tx_id, (e->>'product_id')::uuid, e->>'name',
           (e->>'price')::numeric, (e->>'qty')::int,
           round((e->>'price')::numeric * (e->>'qty')::int),
           (e->>'line_index')::int, 0
    from jsonb_array_elements(v_resolved) e
    where (e->>'sub_index')::int = 0
    returning id, line_index
  )
  select coalesce(jsonb_object_agg(ins.line_index::text, ins.id), '{}'::jsonb)
  into v_base_ids
  from ins;

  insert into public.transaction_items (
    transaction_id, product_id, parent_item_id, name, unit_price, qty,
    line_total, line_index, sub_index
  )
  select v_tx_id, (e->>'product_id')::uuid,
         (v_base_ids->>(e->>'line_index'))::uuid,
         e->>'name', (e->>'price')::numeric, (e->>'qty')::int,
         round((e->>'price')::numeric * (e->>'qty')::int),
         (e->>'line_index')::int, (e->>'sub_index')::int
  from jsonb_array_elements(v_resolved) e
  where (e->>'sub_index')::int > 0;

  -- ------------------------------------------------ potong stok DIRECT
  with need as (
    select (e->>'product_id')::uuid as pid, sum((e->>'qty')::int) as qty
    from jsonb_array_elements(v_resolved) e
    group by 1
  ),
  direct_need as (
    select n.pid, n.qty
    from need n
    where not exists (
      select 1 from public.product_recipes r
      where r.product_id = n.pid and r.store_id = v_row.store_id
    )
  )
  update public.products p
  set stock = p.stock - d.qty,
      updated_at = now()
  from direct_need d
  where p.id = d.pid
    and p.store_id = v_row.store_id
    and p.stock >= d.qty;

  get diagnostics v_rows = row_count;

  select count(distinct (e->>'product_id')::uuid)
  into v_distinct
  from jsonb_array_elements(v_resolved) e
  where not exists (
    select 1 from public.product_recipes r
    where r.product_id = (e->>'product_id')::uuid and r.store_id = v_row.store_id
  );

  if v_rows <> coalesce(v_distinct, 0) then
    raise exception 'submit_transaction: stok produk berubah saat transaksi diproses'
      using errcode = 'serialization_failure';
  end if;

  -- ------------------------------------------------ potong stok RECIPE
  -- Bahan baku sudah dikunci dan dicek ketersediaannya sebelum ada penulisan
  -- apa pun di fungsi ini. Sekarang kurangi dan catat mutasi SALE.
  with deducted as (
    update public.ingredients i
    set current_qty = i.current_qty - sub.need_qty,
        updated_at = now()
    from (
      select r.ingredient_id, sum(r.qty_per_portion * rl.product_qty) as need_qty
      from public.product_recipes r
      join (
        select (e->>'product_id')::uuid as pid, sum((e->>'qty')::int) as product_qty
        from jsonb_array_elements(v_resolved) e
        group by 1
      ) rl on rl.pid = r.product_id
      where r.store_id = v_row.store_id
      group by r.ingredient_id
    ) sub
    where i.id = sub.ingredient_id
      and i.store_id = v_row.store_id
      and i.current_qty >= sub.need_qty
    returning i.id as ingredient_id,
              sub.need_qty as need_qty,
              (i.current_qty + sub.need_qty) as qty_before,
              i.current_qty as qty_after
  )
  insert into public.stock_ledgers (
    store_id, ingredient_id, ref_type, ref_id, type,
    qty_change, qty_before, qty_after, reason_code, notes
  )
  select v_row.store_id, d.ingredient_id, 'transaction', v_tx_id, 'SALE',
         -d.need_qty, d.qty_before, d.qty_after, null,
         'Penjualan transaksi ' || v_tx_id
  from deducted d;

  get diagnostics v_rows = row_count;

  select count(distinct r.ingredient_id)
  into v_distinct
  from public.product_recipes r
  join (
    select (e->>'product_id')::uuid as pid, sum((e->>'qty')::int) as product_qty
    from jsonb_array_elements(v_resolved) e
    group by 1
  ) rl on rl.pid = r.product_id
  where r.store_id = v_row.store_id;

  if v_rows <> coalesce(v_distinct, 0) then
    raise exception 'submit_transaction: stok bahan baku berubah saat transaksi diproses'
      using errcode = 'serialization_failure';
  end if;

  if v_phone is not null and v_loyalty then
    insert into public.customers (store_id, name, phone, visit_count, total_spent)
    values (
      v_row.store_id, coalesce(v_buyer, v_customer.name, v_phone),
      v_phone, 1, v_total
    )
    on conflict (store_id, phone) do update
      set visit_count = customers.visit_count + 1,
          total_spent = customers.total_spent + v_total,
          name = coalesce(nullif(excluded.name, ''), customers.name),
          updated_at = now();
  end if;

  return jsonb_build_object(
    'ok', true, 'idempotent', false,
    'transaction_id', v_tx_id,
    'subtotal', v_subtotal,
    'discount_percent', v_percent,
    'discount', v_discount + v_promo_discount,
    'promo_discount', v_promo_discount,
    'total', v_total,
    'cash_received', v_cash,
    'change_amount', v_change,
    'status', v_status,
    'queue_number', v_queue_number,
    'product_name', v_name_str
  );
end
$fn$;

revoke all on function public.submit_transaction(
  uuid, jsonb, text, numeric, text, text, uuid, text, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.submit_transaction(
  uuid, jsonb, text, numeric, text, text, uuid, text, uuid
) to service_role;

-- =====================================================================
-- Fungsi: approve_stock_opname()
--
-- Perbaikan dibanding 0026:
--   * SELECT ... FOR UPDATE mengunci dokumen, sehingga dua approval paralel
--     tidak bisa memposting stok dua kali.
--   * reason_code wajib untuk setiap baris yang punya selisih.
-- =====================================================================
create or replace function public.approve_stock_opname(
  p_opname_id uuid,
  p_approved_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_store_id uuid;
  v_status   text;
  v_rows     integer;
begin
  -- Kunci dokumen opname lebih dulu: approval kedua akan menunggu, lalu
  -- membaca status terbaru (APPROVED) dan berhenti sebelum memposting ulang.
  select o.store_id, o.status
  into v_store_id, v_status
  from public.stock_opnames o
  where o.id = p_opname_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'opname_not_found');
  end if;

  if v_status <> 'IN_REVIEW' then
    return jsonb_build_object(
      'ok', false, 'error_code', 'opname_not_in_review',
      'detail', 'Sesi opname harus dalam status IN_REVIEW sebelum diapprove (saat ini: ' || v_status || ').'
    );
  end if;

  if exists (
    select 1
    from public.stock_opname_items oi
    where oi.opname_id = p_opname_id
      and oi.variance_qty <> 0
      and coalesce(btrim(oi.reason_code), '') = ''
  ) then
    return jsonb_build_object(
      'ok', false, 'error_code', 'reason_required',
      'detail', 'Kode alasan wajib diisi untuk setiap baris yang memiliki selisih stok.'
    );
  end if;

  -- 1. Update stok bahan baku ke physical_qty.
  -- 2. Tulis ledger OPNAME_ADJUSTMENT untuk variance dan WASTE untuk sisa buang.
  with posted as (
    update public.ingredients i
    set current_qty = oi.physical_qty,
        updated_at = now()
    from public.stock_opname_items oi
    where i.id = oi.ingredient_id
      and i.store_id = v_store_id
      and oi.opname_id = p_opname_id
    returning oi.ingredient_id, oi.system_qty, oi.physical_qty, oi.waste_qty,
              oi.variance_qty, oi.reason_code, oi.notes
  ),
  ledger_rows as (
    select v_store_id as store_id, p.ingredient_id, 'opname' as ref_type,
           p_opname_id as ref_id, 'OPNAME_ADJUSTMENT' as type,
           p.variance_qty as qty_change, p.system_qty as qty_before,
           p.physical_qty as qty_after,
           coalesce(p.reason_code, 'OTHER') as reason_code,
           coalesce(p.notes, 'Opname: koreksi stok fisik') as notes
    from posted p
    where p.variance_qty <> 0

    union all

    select v_store_id as store_id, p.ingredient_id, 'opname' as ref_type,
           p_opname_id as ref_id, 'WASTE' as type,
           -p.waste_qty as qty_change, p.system_qty as qty_before,
           greatest(p.system_qty - p.waste_qty, 0) as qty_after,
           coalesce(p.reason_code, 'OTHER') as reason_code,
           coalesce(p.notes, 'Opname: sisa buang saat pencacahan') as notes
    from posted p
    where p.waste_qty > 0
  )
  insert into public.stock_ledgers (
    store_id, ingredient_id, ref_type, ref_id, type,
    qty_change, qty_before, qty_after, reason_code, notes
  )
  select store_id, ingredient_id, ref_type, ref_id, type,
         qty_change, qty_before, qty_after, reason_code, notes
  from ledger_rows;

  -- 3. Kunci dokumen: tandai APPROVED.
  update public.stock_opnames
  set status = 'APPROVED',
      approved_at = now(),
      approved_by = p_approved_by
  where id = p_opname_id
    and status = 'IN_REVIEW';

  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    -- Jangan pernah kembali dengan ok:false setelah menulis stok: itu akan
    -- meng-commit perubahan sebagian. Raise agar seluruh posting di-rollback.
    raise exception 'approve_stock_opname: status berubah saat posting'
      using errcode = 'serialization_failure';
  end if;

  return jsonb_build_object('ok', true, 'opname_id', p_opname_id, 'status', 'APPROVED');
end
$fn$;

revoke all on function public.approve_stock_opname(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.approve_stock_opname(uuid, uuid) to service_role;

-- =====================================================================
-- Fungsi: restore_transaction_stock()
--
-- Perbaikan dibanding 0026:
--   * SELECT ... FOR UPDATE pada transaksi, sehingga dua retur paralel tidak
--     bisa sama-sama lolos pengecekan.
--   * Menghapus penulisan stock_ledgers untuk produk DIRECT. Schema
--     stock_ledgers.ingredient_id ber-FK ke ingredients, sehingga menulis
--     product_id di sana selalu gagal dan membuat seluruh retur rollback.
--     Mutasi produk DIRECT tetap tercatat di transaction_refunds.
-- =====================================================================
create or replace function public.restore_transaction_stock(
  p_store_id uuid,
  p_transaction_id uuid,
  p_refunded_by uuid,
  p_reason text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_store_id uuid;
  v_status   text;
  v_already  boolean;
begin
  select t.store_id, t.status
  into v_store_id, v_status
  from public.transactions t
  where t.id = p_transaction_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'transaction_not_found');
  end if;

  if v_store_id <> p_store_id then
    return jsonb_build_object(
      'ok', false, 'error_code', 'not_owner',
      'detail', 'Transaksi tidak milik toko Anda.'
    );
  end if;

  if v_status <> 'completed' then
    return jsonb_build_object(
      'ok', false, 'error_code', 'transaction_not_completed',
      'detail', 'Hanya transaksi dengan status completed yang dapat dikembalikan stoknya (saat ini: ' || v_status || ').'
    );
  end if;

  select exists (
    select 1 from public.transaction_refunds r where r.transaction_id = p_transaction_id
  ) into v_already;

  if v_already then
    return jsonb_build_object('ok', false, 'error_code', 'already_refunded');
  end if;

  -- 1. Catat refund (mencegah refund ganda).
  insert into public.transaction_refunds (store_id, transaction_id, refunded_by, reason, notes)
  values (v_store_id, p_transaction_id, p_refunded_by, p_reason, p_notes);

  -- 1b. Tandai transaksi sebagai refunded supaya tidak masuk laporan omzet.
  update public.transactions
  set status = 'refunded'
  where id = p_transaction_id
    and status = 'completed';

  -- 2. Kembalikan stok produk DIRECT (produk yang tidak memiliki resep).
  with direct_items as (
    select ti.product_id as id, sum(ti.qty) as qty
    from public.transaction_items ti
    where ti.transaction_id = p_transaction_id
      and ti.product_id is not null
      and not exists (
        select 1 from public.product_recipes r
        where r.product_id = ti.product_id and r.store_id = v_store_id
      )
    group by ti.product_id
  )
  update public.products p
  set stock = p.stock + d.qty,
      updated_at = now()
  from direct_items d
  where p.id = d.id and p.store_id = v_store_id;

  -- 3. Kembalikan stok bahan baku RECIPE + catat stock_ledger SALE.
  with recipe_items as (
    select ti.product_id as pid, sum(ti.qty) as product_qty
    from public.transaction_items ti
    where ti.transaction_id = p_transaction_id
      and ti.product_id is not null
    group by ti.product_id
  ),
  recipe_needs as (
    select r.store_id, r.ingredient_id, sum(r.qty_per_portion * ri.product_qty) as need_qty
    from public.product_recipes r
    join recipe_items ri on ri.pid = r.product_id
    where r.store_id = v_store_id
    group by r.store_id, r.ingredient_id
  ),
  restored as (
    update public.ingredients i
    set current_qty = i.current_qty + n.need_qty,
        updated_at = now()
    from recipe_needs n
    where i.id = n.ingredient_id and i.store_id = n.store_id
    -- RETURNING melihat nilai BARU: qty_before = sesudah - need.
    returning i.id as ingredient_id,
              n.need_qty as need_qty,
              (i.current_qty - n.need_qty) as qty_before,
              i.current_qty as qty_after
  )
  insert into public.stock_ledgers (
    store_id, ingredient_id, ref_type, ref_id, type,
    qty_change, qty_before, qty_after, reason_code, notes
  )
  select v_store_id, r.ingredient_id, 'transaction', p_transaction_id, 'REFUND',
         r.need_qty, r.qty_before, r.qty_after,
         'REFUND', coalesce(p_notes, 'Retur stok transaksi ' || p_transaction_id)
  from restored r;

  return jsonb_build_object('ok', true, 'transaction_id', p_transaction_id, 'status', 'refunded');
end
$fn$;

revoke all on function public.restore_transaction_stock(uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.restore_transaction_stock(uuid, uuid, uuid, text, text) to service_role;
