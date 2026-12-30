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
    for (const row of tx.items) {
      const key = row.category || 'Lainnya'
      totals.set(key, (totals.get(key) || 0) + row.price * row.qty)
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
    if (tx.method === 'CASH') cash += tx.total
    else qris += tx.total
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
