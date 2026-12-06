import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership } from '@/lib/dal'
import {
  CUSTOMER_COLUMNS,
  DEFAULT_CUSTOMER_PAGE_SIZE,
  MAX_CUSTOMER_PAGE_SIZE,
  sanitizeCustomerSearch,
} from '@/lib/customers'

// GET /api/pelanggan?storeId=xxx -- daftar pelanggan untuk dashboard pemilik.
//
// POST-nya DIHAPUS di pass ini. Endpoint itu:
//   * tidak dipanggil dari mana pun (dicek dengan grep di seluruh repo)
//   * menaikkan visit_count setiap kali dipanggil, tanpa autentikasi selain
//     token kasir dan tanpa rate limit -- artinya siapa pun yang punya link
//     kasir bisa memanggilnya berulang kali sampai nomornya melewati ambang
//     dan berhak diskon selamanya
//   * menggerbangi fitur dengan `subscription_tier !== 'PRO'` mentah, jadi
//     langganan PRO yang sudah kedaluwarsa tetap lolos (temuan C9)
//
// Kunjungan sekarang dinaikkan di dalam RPC submit_transaction()
// (supabase/migrations/0003_transaction_rpc.sql) -- satu kunjungan per
// transaksi yang benar-benar tercatat, dalam transaksi DB yang sama, bukan
// satu per panggilan HTTP. Pratinjau diskon dibaca lewat
// GET /api/cashier/loyalty yang tidak menulis apa pun.
//
// Sejak Stage 3 endpoint ini mendukung pencarian & pagination server-side.
// Tanpa parameter `page`/`pageSize`/`search`, bentuk respons lama (array)
// tetap dipertahankan supaya pemanggil lama tidak rusak.

const NO_STORE = { 'cache-control': 'private, no-store' }

export async function GET(req) {
  const { searchParams } = new URL(req.url)
  const storeId = searchParams.get('storeId')
  if (!storeId) return NextResponse.json({ error: 'storeId diperlukan' }, { status: 400, headers: NO_STORE })

  const { store, error } = await requireStoreOwnership(storeId)
  if (error) return NextResponse.json({ error }, { status: 403, headers: NO_STORE })

  const search = sanitizeCustomerSearch(searchParams.get('search'))
  const wantsPagination =
    searchParams.has('page') || searchParams.has('pageSize') || searchParams.has('search')

  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const rawPageSize = Number.parseInt(
    searchParams.get('pageSize') || String(DEFAULT_CUSTOMER_PAGE_SIZE),
    10
  )
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1
  const pageSize = Math.min(
    MAX_CUSTOMER_PAGE_SIZE,
    Number.isFinite(rawPageSize) && rawPageSize > 0 ? rawPageSize : DEFAULT_CUSTOMER_PAGE_SIZE
  )

  const supabase = await createClient()
  let query = supabase
    .from('customers')
    // Kolom yang dipakai tabel saja. `select('*')` ikut mengirim updated_at
    // dan kolom lain yang tidak pernah dirender.
    .select(CUSTOMER_COLUMNS, wantsPagination ? { count: 'exact' } : undefined)
    .eq('store_id', store.id)

  if (search) {
    query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%`)
  }

  query = query.order('visit_count', { ascending: false })

  if (wantsPagination) {
    const from = (page - 1) * pageSize
    query = query.range(from, from + pageSize - 1)
  }

  const { data, error: dbError, count } = await query

  if (dbError) {
    // Pesan error database tidak dikirim ke client.
    console.error('Gagal memuat pelanggan', { code: dbError.code })
    return NextResponse.json({ error: 'Gagal memuat data pelanggan' }, { status: 500, headers: NO_STORE })
  }

  if (wantsPagination) {
    return NextResponse.json(
      { customers: data || [], total: count || 0, page, pageSize },
      { headers: NO_STORE }
    )
  }

  return NextResponse.json(data || [], { headers: NO_STORE })
}
