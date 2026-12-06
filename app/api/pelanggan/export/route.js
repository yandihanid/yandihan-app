import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership } from '@/lib/dal'
import { checkRateLimit, tooManyRequests } from '@/lib/rateLimit'
import { csvRowsToText } from '@/lib/csv'
import { isPro } from '@/lib/plan'
import { sanitizeCustomerSearch } from '@/lib/customers'
import { wibDateString } from '@/lib/time'

// Export CSV pelanggan. Dipisah dari GET /api/pelanggan supaya daftar
// dashboard tetap kecil (20 baris per halaman), sementara unduhan eksplisit
// boleh mengambil semua baris yang cocok.
//
// Batas 20.000 baris menjaga satu permintaan tidak menghabiskan memori/
// bandwidth server. Untuk toko sebesar itu, unduhan per pencarian lebih masuk
// akal daripada satu file raksasa.

export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }
const MAX_EXPORT_ROWS = 20_000

export async function GET(req) {
  const url = new URL(req.url)
  const { store, user, error: ownErr } = await requireStoreOwnership(url.searchParams.get('storeId'))
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  if (!isPro(store)) {
    return NextResponse.json(
      { error: 'Program pelanggan setia hanya tersedia di paket PRO yang masih aktif.' },
      { status: 403, headers: NO_STORE }
    )
  }

  const rate = await checkRateLimit(`export:pelanggan:${user.id}`, {
    limit: 5,
    windowSeconds: 60,
  })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  const search = sanitizeCustomerSearch(url.searchParams.get('search'))
  const supabase = await createClient()
  let query = supabase
    .from('customers')
    .select('name, phone, visit_count, total_spent')
    .eq('store_id', store.id)

  if (search) {
    query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%`)
  }

  const { data, error } = await query
    .order('visit_count', { ascending: false })
    .limit(MAX_EXPORT_ROWS)

  if (error) {
    console.error('Gagal export pelanggan', { code: error.code })
    return NextResponse.json({ error: 'Gagal menyiapkan file pelanggan' }, { status: 500, headers: NO_STORE })
  }

  const threshold = Number(store.visit_threshold ?? 5)
  const discount = Number(store.discount_percent ?? 10)
  const rows = [['Nama', 'Nomor WA', 'Kunjungan', 'Total Belanja', 'Diskon Aktif']]

  for (const customer of data || []) {
    const visitCount = Number(customer.visit_count ?? 0)
    rows.push([
      customer.name || '',
      customer.phone || '',
      visitCount,
      Number(customer.total_spent ?? 0),
      visitCount >= threshold ? `${discount}%` : 'Belum',
    ])
  }

  const filename = `pelanggan-${wibDateString()}.csv`

  return new NextResponse(csvRowsToText(rows), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      ...NO_STORE,
    },
  })
}
