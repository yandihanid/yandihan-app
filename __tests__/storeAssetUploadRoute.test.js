import { beforeEach, describe, expect, it, vi } from 'vitest'

const { checkRateLimit, createServiceClient, requireStoreOwnership } = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  createServiceClient: vi.fn(),
  requireStoreOwnership: vi.fn(),
}))

vi.mock('next/server', () => ({
  NextResponse: { json: (body, init) => Response.json(body, init) },
}))
vi.mock('@/lib/dal', () => ({ requireStoreOwnership }))
vi.mock('@/utils/supabase/service', () => ({ createServiceClient }))
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit,
  clientIp: () => '203.0.113.7',
  tooManyRequests: () => Response.json({ error: 'Terlalu banyak permintaan' }, { status: 429 }),
}))

import { POST } from '@/app/api/uploads/store-asset/route'

function uploadRequest({
  file = new File(['gambar'], 'foto.jpg', { type: 'image/jpeg' }),
  storeId = 'store-1',
  kind = 'product',
} = {}) {
  const form = new FormData()
  if (storeId) form.set('storeId', storeId)
  form.set('kind', kind)
  if (file) form.append('file', file)

  return new Request('http://localhost/api/uploads/store-asset', {
    method: 'POST',
    body: form,
  })
}

describe('upload aset toko', () => {
  let storage

  beforeEach(() => {
    vi.clearAllMocks()
    storage = {
      upload: vi.fn().mockResolvedValue({ error: null }),
      getPublicUrl: vi.fn(() => ({
        data: { publicUrl: 'https://cdn.example.com/store-assets/store-1/products/foto.jpg' },
      })),
    }
    createServiceClient.mockReturnValue({
      storage: { from: vi.fn(() => storage) },
    })
    requireStoreOwnership.mockResolvedValue({
      store: { id: 'store-1' },
      user: { id: 'user-1' },
      error: null,
    })
    checkRateLimit.mockResolvedValue({ allowed: true })
  })

  it('mengunggah foto produk ke folder toko dan mengembalikan URL publik', async () => {
    const response = await POST(uploadRequest())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      url: 'https://cdn.example.com/store-assets/store-1/products/foto.jpg',
      path: expect.stringMatching(/^store-1\/products\/\d+-[0-9a-f-]+\.jpg$/),
    })
    expect(storage.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^store-1\/products\/\d+-[0-9a-f-]+\.jpg$/),
      expect.any(Uint8Array),
      expect.objectContaining({ contentType: 'image/jpeg', upsert: false })
    )
  })

  it('memakai folder logos untuk logo toko', async () => {
    await POST(uploadRequest({ kind: 'logo' }))

    expect(storage.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^store-1\/logos\/\d+-[0-9a-f-]+\.jpg$/),
      expect.any(Uint8Array),
      expect.any(Object)
    )
  })

  it('menolak tipe file yang bukan gambar', async () => {
    const response = await POST(uploadRequest({
      file: new File(['teks'], 'catatan.txt', { type: 'text/plain' }),
    }))

    expect(response.status).toBe(400)
    expect(storage.upload).not.toHaveBeenCalled()
    expect(requireStoreOwnership).not.toHaveBeenCalled()
  })

  it('menolak upload untuk toko yang bukan milik pengguna', async () => {
    requireStoreOwnership.mockResolvedValue({
      store: null,
      user: null,
      error: 'Toko tidak ditemukan atau bukan milik Anda',
    })

    const response = await POST(uploadRequest())

    expect(response.status).toBe(403)
    expect(storage.upload).not.toHaveBeenCalled()
  })

  it('berhenti sebelum membaca body kalau rate limit per IP terlampaui', async () => {
    checkRateLimit.mockResolvedValueOnce({ allowed: false, retryAfter: 30 })

    const response = await POST(uploadRequest())

    expect(response.status).toBe(429)
    expect(requireStoreOwnership).not.toHaveBeenCalled()
    expect(storage.upload).not.toHaveBeenCalled()
  })
})
