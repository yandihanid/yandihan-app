// Helper daftar server-side (bahan baku, produk) yang dipakai halaman dashboard.
//
// Sebelumnya kedua halaman mengambil semua baris lalu memfilter di browser.
// Semakin lama toko berjalan, payload dan jumlah komponen client yang dirender
// ikut tumbuh tanpa batas. Sekarang filter dan halaman dikirim ke database;
// helper di sini menjaga parsing searchParams tetap konsisten dan aman.

export const INGREDIENT_PAGE_SIZE = 25
export const PRODUCT_PAGE_SIZE = 20

const MAX_PAGE = 1_000_000
const MAX_SEARCH_LENGTH = 80

/**
 * Baca satu searchParam yang bisa berupa string, array, atau undefined.
 * Next.js mengirim array kalau URL punya key yang sama lebih dari sekali.
 */
export function readParam(params, key) {
  const value = params?.get ? params.get(key) : params?.[key]
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return ''
}

/**
 * Nomor halaman yang selalu valid. Nilai aneh (0, negatif, desimal, teks)
 * jatuh ke halaman 1, dan halaman yang terlalu besar dibatasi supaya query
 * `.range()` tidak pernah menerima angka di luar jangkauan yang wajar.
 */
export function parsePage(raw) {
  const value = String(raw ?? '').trim()
  if (!/^\d+$/.test(value)) return 1
  const page = Number(value)
  if (!Number.isSafeInteger(page) || page < 1) return 1
  return Math.min(page, MAX_PAGE)
}

/**
 * Bersihkan kata kunci untuk `.ilike()`.
 *
 * `%` dan `_` adalah wildcard SQL, sedangkan `\` adalah escape-nya. Kalau
 * dibiarkan, mencari "%" akan menampilkan semua baris dan pencarian "_"
 * berubah arti. Karakter kontrol juga dibuang karena tidak pernah muncul di
 * nama bahan/produk yang diketik pemilik.
 */
export function sanitizeSearch(raw, maxLength = MAX_SEARCH_LENGTH) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[%_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

/**
 * Bangun URL daftar dengan filter yang sedang aktif. `page` hanya ditulis
 * kalau bukan halaman pertama supaya URL default tetap bersih.
 */
export function listHref(pathname, params = {}, page = 1) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  if (page > 1) search.set('page', String(page))
  const query = search.toString()
  return query ? `${pathname}?${query}` : pathname
}
