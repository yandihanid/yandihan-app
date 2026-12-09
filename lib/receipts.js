import 'server-only'

/**
 * Bukti pembayaran disimpan di bucket `receipts` yang PRIVATE (migrasi 0030).
 *
 * Yang disimpan di database hanya PATH objek (`<store_id>/<uuid>.<ext>`),
 * bukan URL. URL publik tidak lagi dibuat route transaksi; setiap tampilan
 * (dashboard pemilik, struk publik) menandatangani path itu di server
 * dengan masa berlaku pendek lewat helper ini. Dengan begitu URL bukti
 * tidak bisa ditebak/didaftar siapa pun, dan mencabut akses cukup dengan
 * membiarkan token kedaluwarsa.
 *
 * Helper ini hanya boleh dipanggil dengan service client SETELAH baris
 * transaksi terfilter kepemilikannya (dashboard pemilik memfilter lewat
 * RLS sesi, halaman struk memang publik berdasar id transaksi).
 */
export const RECEIPTS_BUCKET = 'receipts'

const DEFAULT_EXPIRES_SECONDS = 3600

/**
 * Ekstrak path objek dari nilai yang mungkin tersimpan:
 *  - path mentah:            "<store>/<uuid>.jpg"
 *  - URL publik lama:        "https://…/storage/v1/object/public/receipts/<path>"
 *  - URL signed lama:        "https://…/storage/v1/object/sign/receipts/<path>?token=…"
 *  - objek transaksi:        { receipt_path, receipt_url } (receipt_path didahulukan)
 */
export function receiptStoragePath(tx) {
  if (!tx) return null
  const raw = typeof tx === 'string' ? tx : tx.receipt_path || tx.receipt_url
  if (!raw || typeof raw !== 'string') return null

  const clean = raw.split('?')[0]
  const marker = `/${RECEIPTS_BUCKET}/`
  const idx = clean.indexOf(marker)
  const path = (idx >= 0 ? clean.slice(idx + marker.length) : clean).replace(/^\/+/, '')

  if (!path) return null
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/**
 * URL tampil untuk satu bukti. Mengembalikan URL signed; bila penandatangan
 * gagal dan nilai tersimpan lama adalah URL http (baris sebelum migrasi
 * 0030 yang belum ter-backfill), URL lama dipakai sebagai fallback terakhir
 * supaya bukti lama tidak hilang sebelum bucket benar-benar di-privatkan.
 */
export async function createReceiptDisplayUrl(supabase, tx, expiresInSeconds = DEFAULT_EXPIRES_SECONDS) {
  const path = receiptStoragePath(tx)
  if (!path) return null

  try {
    const { data, error } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .createSignedUrl(path, expiresInSeconds)
    if (!error && data?.signedUrl) return data.signedUrl
    if (error) console.error('Gagal menandatangani URL bukti', { code: error.code, message: error.message })
  } catch (err) {
    console.error('Gagal menandatangani URL bukti', { message: err?.message })
  }

  const raw = typeof tx === 'string' ? tx : tx?.receipt_url
  return typeof raw === 'string' && raw.startsWith('http') ? raw : null
}

/**
 * Tanda tangani banyak bukti sekaligus (daftar dashboard).
 * @returns {Promise<Map<string,string>>} id transaksi -> URL tampil
 */
export async function receiptDisplayUrls(supabase, transactions, expiresInSeconds = DEFAULT_EXPIRES_SECONDS) {
  const result = new Map()
  const pathByTxId = new Map()
  const paths = []

  for (const tx of transactions || []) {
    const path = receiptStoragePath(tx)
    if (path) {
      pathByTxId.set(tx.id, path)
      if (!paths.includes(path)) paths.push(path)
    }
  }
  if (paths.length === 0) return result

  const byPath = new Map()
  try {
    const { data, error } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .createSignedUrls(paths, expiresInSeconds)
    if (error) console.error('Gagal menandatangani URL bukti', { code: error.code, message: error.message })
    for (const row of data || []) {
      if (row?.path && row?.signedUrl) byPath.set(row.path, row.signedUrl)
    }
  } catch (err) {
    console.error('Gagal menandatangani URL bukti', { message: err?.message })
  }

  for (const tx of transactions || []) {
    const signed = byPath.get(pathByTxId.get(tx.id))
    if (signed) result.set(tx.id, signed)
    else if (typeof tx.receipt_url === 'string' && tx.receipt_url.startsWith('http')) {
      result.set(tx.id, tx.receipt_url)
    }
  }
  return result
}
