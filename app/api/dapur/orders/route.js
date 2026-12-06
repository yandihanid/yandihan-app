import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership } from '@/lib/dal'

// Alias lama untuk data dapur.
//
// Versi sebelumnya memakai service role tanpa pemeriksaan apa pun: siapa pun
// yang tahu storeId bisa membaca 50 transaksi terakhir toko itu. Sekarang
// endpoint ini memakai sesi pemilik toko + RLS, sama seperti route kitchen.
// Kalau ada layar dapur dengan token kasir, gunakan /api/kitchen/orders yang
// sudah mendukung header x-cashier-token.

const NO_STORE = { 'cache-control': 'private, no-store' }

export async function GET(req) {
  const url = new URL(req.url)
  const storeId = url.searchParams.get('storeId')
  if (!storeId) {
    return NextResponse.json({ error: 'storeId diperlukan' }, { status: 400, headers: NO_STORE })
  }

  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) {
    return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('transactions')
    .select('id, amount, product_name, queue_number, table_number, created_at, status')
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    console.error('Gagal memuat pesanan dapur', { code: error.code, message: error.message })
    return NextResponse.json({ error: 'Gagal memuat pesanan' }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json(data || [], { headers: NO_STORE })
}
