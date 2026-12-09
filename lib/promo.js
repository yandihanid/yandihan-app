// Validasi & status promo, dipakai bersama oleh API dashboard dan UI.
//
// Sebelum ini validasi hanya ada di route dan tidak lengkap: `Number(value)`
// menerima NaN, tanggal bisa berupa string sembarang, batas penggunaan bisa
// pecahan/negatif, dan product_ids berisi duplikat membuat perbandingan
// `products.length !== product_ids.length` menolak promo yang sebenarnya sah.
// Semua aturan sekarang tinggal di satu tempat supaya create dan update tidak
// pernah berbeda perilaku.

export const PROMO_TYPES = ['fixed_price', 'percent_discount']
export const MAX_PROMO_NAME_LENGTH = 120
export const MAX_PROMO_DESCRIPTION_LENGTH = 500
export const MAX_PROMO_USAGE_LIMIT = 1_000_000

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Normalisasi product_ids: buang duplikat/kosong, tolak ID yang bukan UUID. */
export function normalizePromoProductIds(raw) {
  if (!Array.isArray(raw)) {
    return { ids: [], error: 'Minimal 1 produk harus dipilih untuk promo' }
  }

  const ids = []
  const seen = new Set()

  for (const value of raw) {
    if (typeof value !== 'string') {
      return { ids: [], error: 'ID produk tidak valid' }
    }
    const id = value.trim()
    if (!id) continue
    if (!UUID_RE.test(id)) {
      return { ids: [], error: 'ID produk tidak valid' }
    }
    if (!seen.has(id)) {
      seen.add(id)
      ids.push(id)
    }
  }

  if (ids.length === 0) {
    return { ids: [], error: 'Minimal 1 produk harus dipilih untuk promo' }
  }

  return { ids, error: null }
}

/** Nama promo wajib diisi dan panjangnya dibatasi. */
export function parsePromoName(raw, { required = true } = {}) {
  if (raw === undefined) {
    return required
      ? { provided: false, value: null, error: 'Nama promo wajib diisi' }
      : { provided: false, value: null, error: null }
  }

  const value = String(raw ?? '').trim()
  if (!value) {
    return { provided: true, value: null, error: required ? 'Nama promo wajib diisi' : null }
  }
  if (value.length > MAX_PROMO_NAME_LENGTH) {
    return {
      provided: true,
      value: null,
      error: `Nama promo terlalu panjang (maks ${MAX_PROMO_NAME_LENGTH} karakter)`,
    }
  }
  return { provided: true, value, error: null }
}

/** Deskripsi opsional; string kosong berarti NULL. */
export function parsePromoDescription(raw) {
  if (raw === undefined) return { provided: false, value: null, error: null }
  if (raw === null) return { provided: true, value: null, error: null }

  const value = String(raw).trim()
  if (value.length > MAX_PROMO_DESCRIPTION_LENGTH) {
    return {
      provided: true,
      value: null,
      error: `Deskripsi promo terlalu panjang (maks ${MAX_PROMO_DESCRIPTION_LENGTH} karakter)`,
    }
  }
  return { provided: true, value: value || null, error: null }
}

export function validatePromoType(type) {
  if (!PROMO_TYPES.includes(type)) {
    return 'Tipe promo tidak valid (fixed_price atau percent_discount)'
  }
  return null
}

/** Nilai promo: angka finite >= 0; persentase tidak boleh lebih dari 100. */
export function parsePromoValue(type, raw) {
  if (raw === null || raw === undefined || raw === '') {
    return { value: null, error: 'Nilai promo tidak valid' }
  }

  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) {
    return { value: null, error: 'Nilai promo tidak valid' }
  }
  if (type === 'percent_discount' && value > 100) {
    return { value: null, error: 'Diskon persentase maksimal 100%' }
  }
  return { value, error: null }
}

/**
 * Batas penggunaan per nomor telepon.
 * `undefined` = field tidak dikirim (update parsial), `null`/'' = unlimited.
 */
export function parsePromoUsageLimit(raw) {
  if (raw === undefined) return { provided: false, value: null, error: null }
  if (raw === null || raw === '') return { provided: true, value: null, error: null }

  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > MAX_PROMO_USAGE_LIMIT) {
    return {
      provided: true,
      value: null,
      error: `Batas penggunaan harus bilangan bulat 1-${MAX_PROMO_USAGE_LIMIT.toLocaleString('id-ID')}`,
    }
  }
  return { provided: true, value, error: null }
}

/** Tanggal promo. `undefined` = tidak diubah; null/'' = hapus batas. */
export function parsePromoDate(raw, label = 'Tanggal') {
  if (raw === undefined) return { provided: false, iso: null, error: null }
  if (raw === null) return { provided: true, iso: null, error: null }

  const value = String(raw).trim()
  if (!value) return { provided: true, iso: null, error: null }

  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    return { provided: true, iso: null, error: `${label} tidak valid` }
  }
  return { provided: true, iso: date.toISOString(), error: null }
}

/** Rentang promo harus masuk akal: berakhir setelah mulai. */
export function validatePromoWindow(startsAt, endsAt) {
  if (!startsAt || !endsAt) return null
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    return 'Tanggal berakhir harus setelah tanggal mulai'
  }
  return null
}

export function parsePromoActive(raw) {
  if (raw === undefined) return { provided: false, value: null, error: null }
  if (typeof raw !== 'boolean') {
    return { provided: true, value: null, error: 'Status aktif promo tidak valid' }
  }
  return { provided: true, value: raw, error: null }
}

/**
 * Subtotal item-item yang ikut promo (hanya produk utama, sama seperti yang
 * dihitung submit_transaction() dari v_resolved: tambahan/sub tidak ikut
 * dasar hitung promo). `items` boleh memakai product_id (server) atau
 * productId (state keranjang client), masing-masing {qty, price}.
 */
export function promoSubtotalForItems(promo, items) {
  const ids = new Set(promo?.product_ids || [])
  if (ids.size === 0 || !Array.isArray(items)) return 0
  let sum = 0
  for (const item of items) {
    const productId = item?.product_id || item?.productId
    if (!productId || !ids.has(productId)) continue
    sum += (Number(item?.price) || 0) * (Number(item?.qty) || 0)
  }
  return sum
}

/**
 * Diskon promo dalam rupiah — cermin persis perhitungan di dalam
 * submit_transaction() (migrasi 0027/0030):
 *   percent_discount: round(subtotalPromo * value / 100)
 *   fixed_price:      max(0, subtotalPromo - value)
 * lalu dibatasi `cap` (total sebelum promo di jalur pemanggil: setelah
 * diskon loyalitas di kasir, subtotal di pesanan meja). Dipakai untuk
 * pratinjau UI dan nominal pesanan meja; server tetap menghitung ulang
 * secara atomik saat transaksi dicatat.
 */
export function promoDiscountForItems(promo, items, cap = Infinity) {
  if (!promo) return 0
  const promoSubtotal = promoSubtotalForItems(promo, items)
  if (promoSubtotal <= 0) return 0

  let discount = 0
  if (promo.type === 'percent_discount') {
    discount = Math.round((promoSubtotal * (Number(promo.value) || 0)) / 100)
  } else if (promo.type === 'fixed_price') {
    discount = Math.max(0, promoSubtotal - (Number(promo.value) || 0))
  }
  return Math.max(0, Math.min(Number.isFinite(cap) ? cap : Infinity, discount))
}

/**
 * Status yang ditampilkan ke pemilik. `is_active` yang tidak ada (data lama)
 * dianggap aktif karena default kolomnya true.
 */
export function promoStatus(promo, now = Date.now()) {
  if (promo?.is_active === false) return { key: 'inactive', label: 'Nonaktif' }

  const start = promo?.starts_at ? Date.parse(promo.starts_at) : NaN
  const end = promo?.ends_at ? Date.parse(promo.ends_at) : NaN

  if (Number.isFinite(start) && start > now) {
    return { key: 'scheduled', label: 'Terjadwal' }
  }
  if (Number.isFinite(end) && end < now) {
    return { key: 'expired', label: 'Berakhir' }
  }
  return { key: 'active', label: 'Aktif' }
}
