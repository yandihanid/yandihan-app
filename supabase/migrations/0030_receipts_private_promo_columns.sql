-- 0030_receipts_private_promo_columns.sql
--
-- Dua perbaikan lanjutan audit SQA:
--  1. Bukti pembayaran (bucket `receipts`) dibuat PRIVATE. Sebelumnya
--     route transaksi menyimpan getPublicUrl() sehingga siapa pun yang
--     memperoleh/menebak URL bukti bisa membukanya tanpa login. Sekarang
--     yang disimpan hanya PATH objek (`receipt_path`, dan receipt_url
--     legacy diisi path yang sama); tampilan server menandatanganinya
--     dengan masa berlaku pendek (lib/receipts.js).
--  2. transactions mencatat promo yang dipakai: promo_id + promo_discount,
--     supaya diskon promo tampil terpisah di struk (sebelumnya hanya
--     tergabung di selisih original_amount - amount).
--
-- URUTAN: jalankan setelah 0027 dan 0029. File ini mendefinisikan ulang
-- submit_transaction() sebagai salinan final 0027 yang diperbarui untuk
-- mengisi kolom-kolom baru di bawah; definisi 0027 TIDAK diubah supaya
-- urutan migrasi bernomor tetap bisa dijalankan berurutan.
--
-- CATATAN bucket: pernyataan UPDATE storage.buckets di bawah hanya
-- berpengaruh bila bucket `receipts` sudah ada. Bila bucket belum dibuat,
-- buat sebagai PRIVATE dan jangan centang "Public bucket".

alter table public.transactions
  add column if not exists receipt_path text;

alter table public.transactions
  add column if not exists promo_id uuid references public.promos (id) on delete set null;

alter table public.transactions
  add column if not exists promo_discount numeric not null default 0;

create index if not exists transactions_promo_id_idx
  on public.transactions (promo_id)
  where promo_id is not null;

-- Backfill path dari receipt_url publik lama:
-- "https://…/storage/v1/object/public/receipts/<path>" -> "<path>".
update public.transactions t
set receipt_path = substring(t.receipt_url from position('/receipts/' in t.receipt_url) + 10)
where t.receipt_path is null
  and t.receipt_url like '%/receipts/%';

-- Bucket bukti menjadi privat. URL signed tetap bisa dibuat server-side
-- (service_role) untuk pemilik/struk; URL publik lama berhenti berlaku.
update storage.buckets
set public = false
where id = 'receipts';

-- =====================================================================
-- Fungsi final: submit_transaction()
-- Salinan final dari 0027 + pengisian receipt_path/promo_id/promo_discount
-- pada INSERT transaksi. Konsumsi kuota promo tetap di dalam subtransaksi
-- insert yang sama (rollback bersama pada jalur idempoten/konflik).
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
           t.status, t.product_name, t.queue_number, t.promo_discount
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
        'promo_discount', coalesce(v_existing.promo_discount, 0),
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

    -- receipt_url legacy kini berisi PATH objek yang sama dengan
    -- receipt_path (bucket privat, migrasi 0030): URL publik tidak disimpan
    -- lagi; tampilan menandatangani path ini di server.
    -- promo_id hanya terisi bila blok promo di atas benar-benar lolos
    -- (promo tak valid/kuota habis sudah return error sebelum titik ini).
    insert into public.transactions (
      store_id, cashier_id, amount, original_amount, discount_percent,
      product_name, payment_method, receipt_url, receipt_path,
      cash_received, change_amount,
      status, buyer_name, customer_name, customer_phone, client_tx_id,
      promo_id, promo_discount
    ) values (
      v_row.store_id, v_row.cashier_id, v_total, v_subtotal, v_percent,
      v_name_str, p_payment_method, p_receipt_url,
      case
        when p_receipt_url is not null
         and p_receipt_url not like 'http%'
        then p_receipt_url
        else null
      end,
      v_cash, v_change,
      v_status, v_buyer,
      case when v_phone is not null then coalesce(v_buyer, v_customer.name) else null end,
      v_phone, p_client_tx_id,
      case when p_promo_id is not null then p_promo_id else null end,
      coalesce(v_promo_discount, 0)
    )
    returning id, queue_number into v_tx_id, v_queue_number;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if p_client_tx_id is null or v_constraint <> 'transactions_client_tx_id_key' then
      raise;
    end if;

    select t.id, t.store_id, t.amount, t.original_amount,
           t.discount_percent, t.cash_received, t.change_amount,
           t.status, t.product_name, t.queue_number, t.promo_discount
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
      'promo_discount', coalesce(v_existing.promo_discount, 0),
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

