'use client'

/**
 * Upload satu aset toko ke bucket `store-assets` lewat route server.
 *
 * Bucket-nya publik untuk dibaca, tetapi penulisan tetap harus lewat server:
 * service-role key tidak boleh ikut ke browser, dan kepemilikan toko
 * diverifikasi sebelum file disimpan.
 */
export async function uploadStoreAsset(file, { storeId, kind }) {
  if (!file) throw new Error('File gambar tidak ditemukan.')

  const body = new FormData()
  body.set('storeId', String(storeId || ''))
  body.set('kind', String(kind || ''))
  body.append('file', file)

  const response = await fetch('/api/uploads/store-asset', {
    method: 'POST',
    body,
  })

  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.url) {
    throw new Error(data?.error || 'Gagal mengunggah gambar.')
  }

  return data.url
}
