import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership } from '@/lib/dal'
import { csvRowsToText } from '@/lib/csv'
import { checkRateLimit, tooManyRequests } from '@/lib/rateLimit'
import { isWibDateString, wibDateString, wibDayRange, wibLabel } from '@/lib/time'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }
const PAYMENT_FILTERS = new Set(['ALL', 'CASH', 'QRIS/TF'])

function parseRange(params) {
  const today = wibDateString()
  const monthStart = `${today.slice(0, 7)}-01`
  const rawFrom = params.get('from')
  const rawTo = params.get('to')
  let from = isWibDateString(rawFrom) ? rawFrom : monthStart
  let to = isWibDateString(rawTo) ? rawTo : today
  if (from > to) [from, to] = [to, from]
  return { from, to }
}

export async function GET(req) {
  const url = new URL(req.url)
  const { store, user, error: ownErr } = await requireStoreOwnership(url.searchParams.get('storeId'))
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const rate = await checkRateLimit(`export:laporan:${user.id}`, { limit: 10, windowSeconds: 60 })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  const { from, to } = parseRange(url.searchParams)
  const filterRaw = url.searchParams.get('filter')
  const filter = PAYMENT_FILTERS.has(filterRaw) ? filterRaw : 'ALL'

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('report_daily_totals', {
    p_store_id: store.id,
    p_from: wibDayRange(from).start,
    p_to: wibDayRange(to).end,
    p_payment_method: filter === 'ALL' ? null : filter,
  })

  if (error) return NextResponse.json({ error: 'Gagal memuat laporan harian' }, { status: 500, headers: NO_STORE })

  const rows = [['Tanggal (WIB)', 'Transaksi', 'Tunai', 'QRIS/Transfer', 'Rata-rata', 'Omzet']]
  for (const row of data || []) {
    rows.push([
      wibLabel(`${row.sale_date}T00:00:00+07:00`, { day: 'numeric', month: 'long', year: 'numeric' }),
      Number(row.transaction_count ?? 0),
      Number(row.cash_total ?? 0),
      Number(row.qris_transfer_total ?? 0),
      Number(row.average_ticket ?? 0),
      Number(row.gross_total ?? 0),
    ])
  }

  const filterPart = filter === 'ALL' ? 'semua' : filter.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return new Response(csvRowsToText(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="laporan-harian-${from}-${to}-${filterPart}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
