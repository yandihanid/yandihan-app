import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership } from '@/lib/dal'
import { csvRowsToText } from '@/lib/csv'
import { checkRateLimit, tooManyRequests } from '@/lib/rateLimit'
import {
  LEDGER_TYPE_LABELS,
  applyLedgerFilters,
  parseLedgerFilters,
} from '@/lib/ledger'
import { wibDateString, wibLabel } from '@/lib/time'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }

export async function GET(req) {
  const url = new URL(req.url)
  const { store, user, error: ownErr } = await requireStoreOwnership(url.searchParams.get('storeId'))
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const rate = await checkRateLimit(`export:ledger:${user.id}`, { limit: 10, windowSeconds: 60 })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  const filters = parseLedgerFilters(url.searchParams)
  const supabase = await createClient()
  let query = supabase
    .from('stock_ledgers')
    .select(`
      id, ingredient_id, ref_type, ref_id, type, qty_change, qty_before,
      qty_after, reason_code, notes, created_at,
      ingredients ( name, unit )
    `)
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
  query = applyLedgerFilters(query, filters)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: 'Gagal memuat data kartu stok' }, { status: 500, headers: NO_STORE })

  const rows = [[
    'Waktu (WIB)',
    'Bahan Baku',
    'Satuan',
    'Tipe',
    'Perubahan',
    'Sebelum',
    'Sesudah',
    'Alasan',
    'Referensi',
    'Keterangan',
  ]]

  for (const row of data || []) {
    rows.push([
      row.created_at ? wibLabel(row.created_at, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '',
      row.ingredients?.name || '',
      row.ingredients?.unit || '',
      LEDGER_TYPE_LABELS[row.type] || row.type || '',
      Number(row.qty_change ?? 0),
      Number(row.qty_before ?? 0),
      Number(row.qty_after ?? 0),
      row.reason_code || '',
      row.ref_type || '',
      row.notes || '',
    ])
  }

  return new Response(csvRowsToText(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="kartu-stok-${wibDateString()}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
