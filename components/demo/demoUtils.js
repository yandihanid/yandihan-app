import { formatRupiah } from '@/lib/format'

/**
 * Helper murni untuk simulasi demo. Dipisah dari komponen supaya bisa diuji
 * tanpa merender React dan tanpa menyentuh browser.
 */

/** Ubah isi keranjang [{ productId, qty }] menjadi baris lengkap dengan produk. */
export function cartLines(cart, products) {
  return cart
    .map((entry) => {
      const product = products.find((row) => row.id === entry.productId)
      if (!product) return null
      return {
        product,
        qty: entry.qty,
        lineTotal: product.price * entry.qty,
      }
    })
    .filter(Boolean)
}

export function cartItemCount(lines) {
  return lines.reduce((sum, line) => sum + line.qty, 0)
}

export function cartTotal(lines) {
  return lines.reduce((sum, line) => sum + line.lineTotal, 0)
}

/**
 * Nominal cepat untuk pembayaran tunai: uang pas, lalu dua pecahan bulat
 * berikutnya di atas total (kelipatan 50.000 / 100.000 / 200.000).
 */
export function quickCashAmounts(total) {
  if (!Number.isFinite(total) || total <= 0) return []
  const nextNotes = [50000, 100000, 200000].filter((note) => note > total).slice(0, 2)
  return [...new Set([total, ...nextNotes])]
}

/** Jam WIB dengan format yang sama seperti data awal, mis. "10.12". */
export function formatDemoClock(date = new Date()) {
  return date
    .toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    })
    .replace(':', '.')
}

/** Omzet per kategori dari seluruh transaksi. */
export function revenueByCategory(transactions) {
  const totals = new Map()
  for (const tx of transactions) {
    const rows = tx.transaction_items || tx.items || []
    for (const row of rows) {
      const key = row.category || 'Lainnya'
      const amount = row.line_total != null ? row.line_total : (row.price || row.unit_price) * row.qty
      totals.set(key, (totals.get(key) || 0) + amount)
    }
  }
  return [...totals.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
}

/** Total omzet per metode pembayaran. */
export function revenueByMethod(transactions) {
  let cash = 0
  let qris = 0
  for (const tx of transactions) {
    const amount = Number(tx.amount || tx.total) || 0
    if (tx.payment_method === 'CASH' || tx.method === 'CASH') cash += amount
    else qris += amount
  }
  return { cash, qris }
}

/** Ringkasan teks item untuk daftar transaksi, mis. "Nasi Goreng + 2 item lain". */
export function summarizeItems(items) {
  if (!items?.length) return '-'
  const [first, ...rest] = items
  if (rest.length === 0) return `${first.name} ×${first.qty}`
  const others = rest.reduce((sum, row) => sum + row.qty, 0)
  return `${first.name} + ${others} item lain`
}

export function formatMoney(value) {
  return formatRupiah(value)
}

/**
 * Build transaction ID: DEMO${pad4(seq)}-0000-4000-8000-${pad12(12)}
 * so shortTxNumber gives DEMO0011
 */
export function buildTransactionId(seq) {
  return `DEMO${String(seq).padStart(4, '0')}-0000-4000-8000-${String(seq).padStart(12, '0')}`
}

/**
 * Build queue number: A-${pad3(seq)}
 */
export function buildQueueNumber(seq) {
  const pad3 = (n) => String(n).padStart(3, '0')
  return `A-${pad3(seq)}`
}

/**
 * Compute checkout totals from cart lines.
 * Returns { subtotal, loyaltyDiscount, loyaltyDiscountAmount, promoDiscount, total, change }
 */
export function checkoutTotals({ lines, store, customer, promo, paymentMethod, cashReceived, serviceFee = 1000, applyLoyalty = false }) {
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0)
  
  // Loyalty discount
  let loyaltyDiscountPercent = 0
  let loyaltyDiscountAmount = 0
  if (applyLoyalty && customer) {
    const { discountPercent, eligible } = loyaltyState(store, customer)
    loyaltyDiscountPercent = eligible ? discountPercent : 0
    loyaltyDiscountAmount = loyaltyDiscountPercent > 0 ? Math.round((subtotal * loyaltyDiscountPercent) / 100) : 0
  }
  const afterLoyalty = subtotal - loyaltyDiscountAmount
  
  // Promo discount
  let promoDiscount = 0
  if (promo && lines.length > 0) {
    const items = lines.map(line => ({
      productId: line.product?.id || line.productId,
      qty: line.qty,
      price: line.product?.price || line.price
    }))
    promoDiscount = promoDiscountForItems(promo, items, afterLoyalty)
  }
  
  const total = afterLoyalty - promoDiscount + serviceFee
  
  // Cash change
  let change = null
  if (paymentMethod === 'CASH' && cashReceived != null) {
    change = Math.max(0, cashReceived - total)
  }
  
  return {
    subtotal,
    loyaltyDiscountPercent,
    loyaltyDiscountAmount,
    promoDiscount,
    total,
    change,
    serviceFee,
  }
}

/**
 * Filter transactions by time range and payment method.
 * Returns filtered transactions array.
 */
export function filterTransactions(transactions, { timeFilter, paymentFilter, now = new Date() }) {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
  const DAY_MS = 24 * 60 * 60 * 1000
  
  let start = null
  let end = null
  
  if (timeFilter === 'TODAY') {
    const day = new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10)
    start = new Date(`${day}T00:00:00+07:00`).toISOString()
    end = new Date(`${day}T23:59:59+07:00`).toISOString()
  } else if (timeFilter === 'THIS_MONTH') {
    const [year, month] = new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 7).split('-')
    start = new Date(`${year}-${month}-01T00:00:00+07:00`).toISOString()
    const nextMonth = parseInt(month) === 12 ? 1 : parseInt(month) + 1
    const nextYear = parseInt(month) === 12 ? parseInt(year) + 1 : parseInt(year)
    end = new Date(`${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+07:00`).toISOString()
  } else if (timeFilter === 'LAST_7_DAYS') {
    const today = new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10)
    const startDate = new Date(`${today}T00:00:00+07:00`).getTime() - 6 * DAY_MS
    start = new Date(startDate).toISOString()
    end = new Date(`${today}T23:59:59+07:00`).toISOString()
  }
  
  return transactions.filter(tx => {
    if (tx.status === 'refunded') return false
    if (paymentFilter && paymentFilter !== 'ALL' && tx.payment_method !== paymentFilter) return false
    if (start && tx.created_at < start) return false
    if (end && tx.created_at >= end) return false
    return true
  })
}

/**
 * Compute dashboard totals from transactions.
 * Returns { totalIncome, transactionCount, cashTotal, qrisTotal }
 */
export function dashboardTotals(transactions) {
  let totalIncome = 0
  let transactionCount = 0
  let cashTotal = 0
  let qrisTotal = 0
  
  for (const tx of transactions) {
    if (tx.status === 'refunded') continue
    const amount = Number(tx.amount) || 0
    totalIncome += amount
    transactionCount++
    if (tx.payment_method === 'CASH') cashTotal += amount
    else qrisTotal += amount
  }
  
  return { totalIncome, transactionCount, cashTotal, qrisTotal }
}

/**
 * Get month date range for report.
 */
export function reportMonthDates(offset = 0, now = new Date()) {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
  const [year, month] = new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 7).split('-')
  const target = new Date(Date.UTC(year, month - 1 + offset, 1))
  const nextMonth = target.getUTCMonth() === 11 ? 0 : target.getUTCMonth() + 1
  const nextYear = target.getUTCMonth() === 11 ? target.getUTCFullYear() + 1 : target.getUTCFullYear()
  const start = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), 1)).toISOString()
  const end = new Date(Date.UTC(nextYear, nextMonth, 1)).toISOString()
  return { from: start, to: end }
}

/**
 * Quick date ranges for reports.
 */
export function reportQuickRanges(now = new Date()) {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
  const DAY_MS = 24 * 60 * 60 * 1000
  const today = new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10)
  
  return [
    { label: 'Hari ini', from: `${today}T00:00:00+07:00`, to: `${today}T23:59:59+07:00` },
    { label: '7 hari', from: new Date(new Date(`${today}T00:00:00+07:00`).getTime() - 6 * DAY_MS).toISOString(), to: `${today}T23:59:59+07:00` },
    { label: 'Bulan ini', ...reportMonthDates(0, now) },
    { label: 'Bulan lalu', ...reportMonthDates(-1, now) },
  ]
}

/**
 * Daily report rows from transactions.
 */
export function reportDaily(transactions, { from, to }) {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
  
  const daily = new Map()
  
  for (const tx of transactions) {
    if (tx.status === 'refunded') continue
    if (tx.created_at < from || tx.created_at >= to) continue
    
    const day = new Date(new Date(tx.created_at).getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10)
    const existing = daily.get(day) || { sale_date: day, transaction_count: 0, cash_total: 0, qris_transfer_total: 0, gross_total: 0 }
    const amount = Number(tx.amount) || 0
    
    existing.transaction_count++
    existing.gross_total += amount
    if (tx.payment_method === 'CASH') existing.cash_total += amount
    else existing.qris_transfer_total += amount
    
    daily.set(day, existing)
  }
  
  return [...daily.values()]
    .map(row => ({
      ...row,
      average_ticket: row.transaction_count > 0 ? Math.round(row.gross_total / row.transaction_count) : 0
    }))
    .sort((a, b) => a.sale_date.localeCompare(b.sale_date))
}

/**
 * Top products from transactions.
 */
export function reportTopProducts(transactions, { from, to }) {
  const productTotals = new Map()
  
  for (const tx of transactions) {
    if (tx.status === 'refunded') continue
    if (tx.created_at < from || tx.created_at >= to) continue
    if (!tx.transaction_items) continue
    
    for (const item of tx.transaction_items) {
      // Skip fee lines (category Layanan)
      if (item.category === 'Layanan') continue
      
      const existing = productTotals.get(item.product_id) || { product_name: item.name, quantity_sold: 0 }
      existing.quantity_sold += item.qty
      productTotals.set(item.product_id, existing)
    }
  }
  
  return [...productTotals.values()]
    .sort((a, b) => b.quantity_sold - a.quantity_sold)
}

/**
 * Cashier performance from transactions.
 */
export function reportCashierPerformance(transactions, { from, to }) {
  const cashierTotals = new Map()
  
  for (const tx of transactions) {
    if (tx.status === 'refunded') continue
    if (tx.created_at < from || tx.created_at >= to) continue
    
    const name = tx.cashiers?.name || tx.cashier_name || 'Tidak diketahui'
    const existing = cashierTotals.get(name) || { cashier_name: name, gross_total: 0 }
    existing.gross_total += Number(tx.amount) || 0
    cashierTotals.set(name, existing)
  }
  
  return [...cashierTotals.values()].sort((a, b) => b.gross_total - a.gross_total)
}

/**
 * Payment split from transactions.
 */
export function reportPaymentSplit(transactions, { from, to }) {
  const paymentTotals = new Map()
  
  for (const tx of transactions) {
    if (tx.status === 'refunded') continue
    if (tx.created_at < from || tx.created_at >= to) continue
    
    const method = tx.payment_method || 'Lainnya'
    const existing = paymentTotals.get(method) || { payment_method: method, gross_total: 0 }
    existing.gross_total += Number(tx.amount) || 0
    paymentTotals.set(method, existing)
  }
  
  return [...paymentTotals.values()].sort((a, b) => b.gross_total - a.gross_total)
}

/**
 * Validate promo form input.
 * Returns { error: string|null, payload: object|null }
 */
export function validatePromoForm(input) {
  const MAX_NAME_LENGTH = 120
  const MAX_DESC_LENGTH = 500
  const MAX_USAGE_LIMIT = 1000000
  
  // Required fields
  if (!input.name || !input.name.trim()) {
    return { error: 'Nama promo wajib diisi', payload: null }
  }
  if (input.name.length > MAX_NAME_LENGTH) {
    return { error: 'Nama promo terlalu panjang (maks 120 karakter)', payload: null }
  }
  if (input.description && input.description.length > MAX_DESC_LENGTH) {
    return { error: 'Deskripsi promo terlalu panjang (maks 500 karakter)', payload: null }
  }
  if (!input.product_ids || input.product_ids.length === 0) {
    return { error: 'Minimal 1 produk harus dipilih', payload: null }
  }
  
  // Value validation
  if (input.type === 'percent') {
    const val = Number(input.value)
    if (!Number.isFinite(val) || val < 0) {
      return { error: 'Nilai promo tidak valid', payload: null }
    }
    if (val > 100) {
      return { error: 'Diskon persentase maksimal 100%', payload: null }
    }
  } else if (input.type === 'fixed_price') {
    const val = Number(input.value)
    if (!Number.isFinite(val) || val < 0) {
      return { error: 'Nilai promo tidak valid', payload: null }
    }
  }
  
  // Usage limit
  if (input.usage_limit_per_phone !== undefined && input.usage_limit_per_phone !== null && input.usage_limit_per_phone !== '') {
    const limit = Number(input.usage_limit_per_phone)
    if (!Number.isInteger(limit) || limit < 1) {
      return { error: 'Batas penggunaan harus bilangan bulat minimal 1', payload: null }
    }
    if (limit > MAX_USAGE_LIMIT) {
      return { error: 'Batas penggunaan terlalu besar', payload: null }
    }
  }
  
  // Date validation
  let startsAt = null
  let endsAt = null
  
  if (input.starts_at) {
    const starts = new Date(input.starts_at)
    if (!Number.isFinite(starts.getTime())) {
      return { error: 'Tanggal mulai tidak valid', payload: null }
    }
    startsAt = starts.toISOString()
  }
  
  if (input.ends_at) {
    const ends = new Date(input.ends_at)
    if (!Number.isFinite(ends.getTime())) {
      return { error: 'Tanggal berakhir tidak valid', payload: null }
    }
    endsAt = ends.toISOString()
  }
  
  if (startsAt && endsAt && startsAt >= endsAt) {
    return { error: 'Tanggal berakhir harus setelah tanggal mulai', payload: null }
  }
  
  const payload = {
    name: input.name.trim(),
    description: input.description?.trim() || null,
    type: input.type,
    value: Number(input.value),
    starts_at: startsAt,
    ends_at: endsAt,
    active: !!input.active,
    product_ids: input.product_ids,
    usage_limit_per_phone: input.usage_limit_per_phone ? Number(input.usage_limit_per_phone) : null,
  }
  
  return { error: null, payload }
}

/**
 * Loyalty state calculation (copied from lib/loyalty for demo independence)
 */
function loyaltyState(store, customer) {
  const enabled = Boolean(store?.pelanggan_enabled) && Boolean(store?.subscription_tier === 'PRO')
  const threshold = Math.max(1, Number.parseInt(store?.visit_threshold, 10) || 5)
  const configured = Math.min(100, Math.max(0, Number.parseInt(store?.discount_percent, 10) || 10))
  const visitCount = Math.max(0, Number.parseInt(customer?.visit_count, 10) || 0)
  const eligible = enabled && visitCount >= threshold && configured > 0
  
  return {
    enabled,
    threshold,
    visitCount,
    known: Boolean(customer),
    discountPercent: eligible ? configured : 0,
    configuredPercent: configured,
    eligible,
    visitsToGo: enabled ? Math.max(0, threshold - visitCount) : null,
  }
}

/**
 * Promo discount calculation (copied from lib/promo for demo independence)
 */
function promoDiscountForItems(promo, items, cap) {
  if (!promo || items.length === 0) return 0
  
  const promoProductIds = new Set(promo.product_ids)
  const matchingItems = items.filter(item => promoProductIds.has(item.productId))
  const subtotalPromo = matchingItems.reduce((sum, item) => sum + item.price * item.qty, 0)
  
  if (subtotalPromo === 0) return 0
  
  let discount = 0
  if (promo.type === 'percent') {
    discount = Math.round((subtotalPromo * promo.value) / 100)
  } else if (promo.type === 'fixed_price') {
    discount = Math.max(0, subtotalPromo - promo.value)
  }
  
  // Apply usage limit per phone if set
  if (promo.usage_limit_per_phone && discount > 0) {
    // In demo, we just apply the discount without tracking usage
    // Real app tracks per phone
  }
  
  return Math.min(discount, cap)
}

/**
 * Sample proof data URL for demo QRIS proof.
 */
export const SAMPLE_PROOF_DATA_URL = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMjAwIDEwMCI+PHJlY3Qgd2lkdGg9IjIwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiNlZWUiLz48dGV4dCB4PSIxMDAiIHk9IjUwIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtc2l6ZT0iMTQiIGZpbGw9IiM5OTkiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj5CVUdUSSBUUkFOU0ZFUjwvdGV4dD48L3N2Zz4='