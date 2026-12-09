import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authorizeCashier, checkRateLimit } = vi.hoisted(() => ({
  authorizeCashier: vi.fn(),
  checkRateLimit: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({
  NextResponse: { json: (body, init) => Response.json(body, init) },
}))
vi.mock('@/lib/cashierAuth', () => ({
  authorizeCashier,
  readCashierToken: (request) => request.headers.get('x-cashier-token'),
  tokenBucket: (prefix, token) => `${prefix}:${token}`,
}))
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit,
  tooManyRequests: () => Response.json({ error: 'Terlalu banyak permintaan' }, { status: 429 }),
}))
vi.mock('@/utils/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))

import { GET } from '@/app/api/cashier/promos/route'

function request() {
  return new Request('http://localhost/api/cashier/promos', {
    headers: { 'x-cashier-token': 'store-token' },
  })
}

function queryResolving(result) {
  const query = {}
  for (const method of ['select', 'eq', 'order', 'in']) {
    query[method] = vi.fn(() => query)
  }
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject)
  return query
}

function promoSupabase({ promos, products }) {
  const queries = {
    promos: queryResolving({ data: promos, error: null }),
    products: queryResolving({ data: products, error: null }),
  }
  return {
    supabase: { from: vi.fn((table) => queries[table]) },
    queries,
  }
}

const PROMO_ID = '123e4567-e89b-12d3-a456-426614174000'
const PRODUCT_ID = '223e4567-e89b-12d3-a456-426614174000'

describe('GET /api/cashier/promos (tanpa gate loyalitas)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    checkRateLimit.mockResolvedValue({ allowed: true })
  })

  it('returns active promos even when pelanggan_enabled is false', async () => {
    const { supabase, queries } = promoSupabase({
      promos: [
        {
          id: PROMO_ID,
          name: 'Diskon Kopi',
          type: 'percent_discount',
          value: 20,
          product_ids: [PRODUCT_ID],
          usage_limit_per_phone: 1,
          starts_at: null,
          ends_at: null,
          is_active: true,
        },
        {
          id: '323e4567-e89b-12d3-a456-426614174000',
          name: 'Sudah Berakhir',
          type: 'percent_discount',
          value: 10,
          product_ids: [PRODUCT_ID],
          usage_limit_per_phone: null,
          starts_at: null,
          ends_at: '2000-01-01T00:00:00.000Z',
          is_active: true,
        },
      ],
      products: [{ id: PRODUCT_ID, name: 'Kopi', price: 10000 }],
    })
    // Cashier sengaja TANPA stores.pelanggan_enabled: route tidak boleh
    // lagi membaca/membutuhkannya.
    authorizeCashier.mockResolvedValue({
      cashier: { id: 'cashier-1', store_id: 'store-1' },
      supabase,
    })

    const req = request()
    const response = await GET(req)

    expect(response.status).toBe(200)
    // authorizeCashier dipanggil tanpa select kolom gate loyalitas.
    expect(authorizeCashier).toHaveBeenCalledWith(req)
    expect(queries.promos.eq).toHaveBeenCalledWith('store_id', 'store-1')
    const body = await response.json()
    expect(body.promos).toHaveLength(1)
    expect(body.promos[0]).toMatchObject({ id: PROMO_ID, name: 'Diskon Kopi', value: 20 })
    expect(body.promos[0].products).toEqual([{ id: PRODUCT_ID, name: 'Kopi', price: 10000 }])
  })

  it('passes through cashier authorization errors', async () => {
    authorizeCashier.mockResolvedValue({
      error: 'Sesi kasir berakhir. Silakan masuk kembali.',
      status: 401,
    })

    const response = await GET(request())

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      error: 'Sesi kasir berakhir. Silakan masuk kembali.',
    })
  })
})
