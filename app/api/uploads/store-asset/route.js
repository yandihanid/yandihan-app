import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { requireStoreOwnership } from '@/lib/dal'
import { createServiceClient } from '@/utils/supabase/service'
import { checkRateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit'
import {
  MAX_STORE_ASSET_BYTES,
  STORE_ASSETS_BUCKET,
  storeAssetExtension,
} from '@/lib/storeAssets'

const NO_STORE = { 'cache-control': 'private, no-store' }
const KINDS = new Set(['product', 'logo'])

/**
 * Upload foto produk / logo toko.
 *
 * Bucket `store-assets` bersifat publik untuk dibaca, tetapi penulisan harus
 * lewat route ini: pemilik diverifikasi lewat requireStoreOwnership(), ukuran
 * dan tipe file dibatasi, dan service-role key tidak pernah sampai ke browser.
 */
export async function POST(req) {
  // Batas per IP dipasang sebelum body multipart dibaca, supaya request tanpa
  // login tidak bisa memaksa server memproses file besar berulang kali.
  const perIp = await checkRateLimit(`upload:store-asset:ip:${clientIp(req)}`, {
    limit: 30,
    windowSeconds: 60,
  })
  if (!perIp.allowed) return tooManyRequests(perIp.retryAfter)

  const contentLength = Number(req.headers.get('content-length') || 0)
  if (contentLength > MAX_STORE_ASSET_BYTES + 100_000) {
    return NextResponse.json(
      { error: 'Ukuran file terlalu besar. Maksimal 2 MB.' },
      { status: 413, headers: NO_STORE }
    )
  }

  let form
  try {
    form = await req.formData()
  } catch {
    return NextResponse.json(
      { error: 'Body upload tidak valid.' },
      { status: 400, headers: NO_STORE }
    )
  }

  const storeId = String(form.get('storeId') || '').trim()
  const kind = String(form.get('kind') || '').trim()
  const file = form.get('file')

  if (!storeId) {
    return NextResponse.json({ error: 'storeId diperlukan.' }, { status: 400, headers: NO_STORE })
  }
  if (!KINDS.has(kind)) {
    return NextResponse.json({ error: 'Jenis upload tidak valid.' }, { status: 400, headers: NO_STORE })
  }
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    return NextResponse.json({ error: 'File gambar diperlukan.' }, { status: 400, headers: NO_STORE })
  }

  const mime = String(file.type || '').toLowerCase()
  const extension = storeAssetExtension(mime)
  if (!extension) {
    return NextResponse.json(
      { error: 'Format gambar harus JPG, PNG, WEBP, atau GIF.' },
      { status: 400, headers: NO_STORE }
    )
  }

  if (!file.size || file.size > MAX_STORE_ASSET_BYTES) {
    return NextResponse.json(
      { error: 'Ukuran file terlalu besar. Maksimal 2 MB.' },
      { status: 413, headers: NO_STORE }
    )
  }

  const { store, user, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) {
    return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })
  }

  const perUser = await checkRateLimit(`upload:store-asset:${user.id}`, {
    limit: 30,
    windowSeconds: 60,
  })
  if (!perUser.allowed) return tooManyRequests(perUser.retryAfter)

  const buffer = new Uint8Array(await file.arrayBuffer())
  const folder = kind === 'logo' ? 'logos' : 'products'
  const path = `${store.id}/${folder}/${Date.now()}-${randomUUID()}.${extension}`

  const supabase = createServiceClient()
  const { error: uploadErr } = await supabase.storage
    .from(STORE_ASSETS_BUCKET)
    .upload(path, buffer, {
      contentType: mime,
      cacheControl: '31536000',
      upsert: false,
    })

  if (uploadErr) {
    console.error('Gagal mengunggah aset toko', {
      storeId: store.id,
      kind,
      code: uploadErr.statusCode,
      message: uploadErr.message,
    })
    return NextResponse.json(
      { error: 'Gagal mengunggah gambar. Coba lagi.' },
      { status: 500, headers: NO_STORE }
    )
  }

  const { data } = supabase.storage.from(STORE_ASSETS_BUCKET).getPublicUrl(path)
  if (!data?.publicUrl) {
    return NextResponse.json(
      { error: 'URL gambar tidak tersedia.' },
      { status: 500, headers: NO_STORE }
    )
  }

  return NextResponse.json({ url: data.publicUrl, path }, { headers: NO_STORE })
}
