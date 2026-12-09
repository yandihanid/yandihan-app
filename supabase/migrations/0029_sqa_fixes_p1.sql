-- 0029_sqa_fixes_p1.sql
--
-- Perbaikan P1 hasil audit SQA:
--   1. get_store_unpaid_balance(): agregasi saldo payout di SQL. Sebelumnya
--      lib/storePayout.js menarik SEMUA baris table_orders paid ke aplikasi;
--      PostgREST memotong di 1000 baris sehingga toko besar saldonya salah.
--   2. finalize_table_order_settlement(): finalisasi pesanan meja (tandai
--      transaksi KDS/antrean, catat biaya layanan, set nominal, tandai order
--      paid) dalam SATU transaksi DB. Sebelumnya langkah-langkah ini update
--      terpisah di JS dan error-nya hanya di-console.error, sehingga order
--      bisa berstatus paid padahal transaksi tidak masuk KDS / nominal beda.
--   3. Kasir virtual "On the Table": buang duplikat lama lalu unique index
--      parsial (store_id, name) supaya getOrCreateTableCashier() aman dari
--      race select-lalu-insert.
--
-- Idempoten: create or replace + if not exists. Jalankan setelah 0028.

-- =====================================================================
-- 1. Agregasi saldo payout per toko
-- =====================================================================
create or replace function public.get_store_unpaid_balance(p_store_id uuid)
returns table (
  gross numeric,
  service_fee numeric,
  order_count bigint,
  period_start timestamptz,
  period_end timestamptz
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select
    coalesce(sum(t.subtotal), 0)::numeric as gross,
    coalesce(sum(t.service_fee), 0)::numeric as service_fee,
    count(*)::bigint as order_count,
    min(t.paid_at) as period_start,
    max(t.paid_at) as period_end
  from public.table_orders t
  where t.store_id = p_store_id
    and t.status = 'paid'
    and t.payout_id is null;
$fn$;

revoke all on function public.get_store_unpaid_balance(uuid) from public, anon, authenticated;
grant execute on function public.get_store_unpaid_balance(uuid) to service_role;

-- =====================================================================
-- 2. Finalisasi settlement pesanan meja secara atomik
-- =====================================================================
create or replace function public.finalize_table_order_settlement(
  p_order_id uuid,
  p_transaction_id uuid,
  p_table_number integer,
  p_amount numeric,
  p_service_fee numeric,
  p_invoice_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_queue integer;
  v_fee_exists boolean;
  v_last integer;
begin
  perform 1 from public.table_orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'order_not_found');
  end if;

  -- Transaksi dari submit_transaction belum tahu nomor meja dan (kalau toko
  -- tidak memakai waiting list) berstatus 'completed'. Update ini memicu
  -- trigger assign_fnb_queue_number sehingga nomor antrean terbit.
  update public.transactions
  set table_number = p_table_number,
      kitchen_status = 'pending',
      status = 'pending'
  where id = p_transaction_id
  returning queue_number into v_queue;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'transaction_not_found');
  end if;

  if coalesce(p_service_fee, 0) > 0 then
    select exists (
      select 1 from public.transaction_items ti
      where ti.transaction_id = p_transaction_id
        and ti.product_id is null
        and ti.name = 'Biaya layanan pemesanan'
    ) into v_fee_exists;

    if not v_fee_exists then
      select coalesce(max(ti.line_index), 0) into v_last
      from public.transaction_items ti
      where ti.transaction_id = p_transaction_id;

      insert into public.transaction_items (
        transaction_id, product_id, name, unit_price, qty,
        line_total, line_index, sub_index
      ) values (
        p_transaction_id, null, 'Biaya layanan pemesanan', p_service_fee, 1,
        p_service_fee, v_last + 1, 0
      );
    end if;

    update public.transactions
    set amount = p_amount,
        original_amount = p_amount
    where id = p_transaction_id;
  end if;

  update public.table_orders
  set status = 'paid',
      transaction_id = p_transaction_id,
      queue_number = v_queue,
      xendit_invoice_id = p_invoice_id,
      paid_at = now(),
      updated_at = now()
  where id = p_order_id;

  return jsonb_build_object('ok', true, 'queue_number', v_queue);
end
$fn$;

revoke all on function public.finalize_table_order_settlement(uuid, uuid, integer, numeric, numeric, text) from public, anon, authenticated;
grant execute on function public.finalize_table_order_settlement(uuid, uuid, integer, numeric, numeric, text) to service_role;

-- =====================================================================
-- 3. Kasir virtual "On the Table": dedupe + unique index parsial
-- =====================================================================
do $dedupe$
declare
  r record;
  v_keeper uuid;
begin
  for r in
    select c.store_id
    from public.cashiers c
    where c.name = 'On the Table'
    group by c.store_id
    having count(*) > 1
  loop
    select c.id into v_keeper
    from public.cashiers c
    where c.store_id = r.store_id and c.name = 'On the Table'
    order by c.created_at asc, c.id asc
    limit 1;

    update public.transactions t
    set cashier_id = v_keeper
    where t.cashier_id in (
      select c.id from public.cashiers c
      where c.store_id = r.store_id and c.name = 'On the Table' and c.id <> v_keeper
    );

    delete from public.cashier_sessions cs
    where cs.cashier_id in (
      select c.id from public.cashiers c
      where c.store_id = r.store_id and c.name = 'On the Table' and c.id <> v_keeper
    );

    delete from public.cashiers c
    where c.store_id = r.store_id and c.name = 'On the Table' and c.id <> v_keeper;
  end loop;
end
$dedupe$;

create unique index if not exists cashiers_virtual_on_table_unique
  on public.cashiers (store_id, name)
  where name = 'On the Table';
