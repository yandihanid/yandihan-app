/**
 * Aturan upload aset toko (foto produk dan logo).
 *
 * Dipakai bersama oleh route upload di server dan form di browser. File ini
 * sengaja tidak memakai `server-only` karena konstanta batas ukuran juga
 * dibutuhkan untuk pesan validasi di sisi klien.
 */

export const STORE_ASSETS_BUCKET = 'store-assets'

/** Batas ukuran file setelah kompresi di browser. */
export const MAX_STORE_ASSET_BYTES = 2 * 1024 * 1024

export const STORE_ASSET_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

/** Ekstensi aman berdasarkan MIME, atau null kalau tipe tidak didukung. */
export function storeAssetExtension(mime) {
  return STORE_ASSET_TYPES[String(mime || '').toLowerCase()] || null
}
