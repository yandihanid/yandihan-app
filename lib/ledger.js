import { isWibDateString, wibDayRange } from './time'

/** Label tipe mutasi dipakai di tabel, filter, dan export CSV. */
export const LEDGER_TYPE_LABELS = {
  SALE: 'Penjualan',
  PURCHASE: 'Pembelian',
  WASTE: 'Sisa Buang',
  OPNAME_ADJUSTMENT: 'Koreksi Opname',
  REFUND: 'Retur Stok',
}

export const LEDGER_PAGE_SIZE = 50

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function paramValue(params, key) {
  const value = params?.get ? params.get(key) : params?.[key]
  return typeof value === 'string' ? value : ''
}

/**
 * Baca filter ledger dari searchParams halaman atau URLSearchParams route.
 * Nilai yang tidak dikenal dibuang, bukan diteruskan ke PostgREST.
 */
export function parseLedgerFilters(params) {
  const ingredientRaw = paramValue(params, 'ingredient').trim()
  const ingredient = UUID_RE.test(ingredientRaw) ? ingredientRaw : ''

  const typeRaw = paramValue(params, 'type').trim()
  const type = Object.hasOwn(LEDGER_TYPE_LABELS, typeRaw) ? typeRaw : ''

  const fromRaw = paramValue(params, 'from').trim()
  const toRaw = paramValue(params, 'to').trim()
  let from = isWibDateString(fromRaw) ? fromRaw : ''
  let to = isWibDateString(toRaw) ? toRaw : ''
  if (from && to && from > to) [from, to] = [to, from]

  const pageRaw = paramValue(params, 'page').trim()
  const pageNumber = /^\d+$/.test(pageRaw) ? Number(pageRaw) : 1
  const page = Math.min(Math.max(pageNumber, 1), 1000000)

  return { ingredient, type, from, to, page }
}

export function hasLedgerFilters(filters) {
  return Boolean(filters.ingredient || filters.type || filters.from || filters.to)
}

/** Pasang filter yang sudah divalidasi ke query Supabase. */
export function applyLedgerFilters(query, filters) {
  let next = query
  if (filters.ingredient) next = next.eq('ingredient_id', filters.ingredient)
  if (filters.type) next = next.eq('type', filters.type)
  if (filters.from) next = next.gte('created_at', wibDayRange(filters.from).start)
  if (filters.to) next = next.lt('created_at', wibDayRange(filters.to).end)
  return next
}

export function ledgerHref(filters, page = 1) {
  const params = new URLSearchParams()
  if (filters.ingredient) params.set('ingredient', filters.ingredient)
  if (filters.type) params.set('type', filters.type)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return `/dashboard/inventory/ledger${query ? `?${query}` : ''}`
}

export function ledgerExportHref(storeId, filters) {
  const params = new URLSearchParams({ storeId })
  if (filters.ingredient) params.set('ingredient', filters.ingredient)
  if (filters.type) params.set('type', filters.type)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  return `/api/export/ledger?${params.toString()}`
}
