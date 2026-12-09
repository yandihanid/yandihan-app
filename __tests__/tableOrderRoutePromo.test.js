import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createServiceClient, createXenditInvoice, checkRateLimit } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
  createXenditInvoice: vi.fn(),
  checkRateLimit: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({
  NextResponse: { json: (body, init) => Response.json(body, init) },
}))
vi.mock('@/utils/supabase/service', () => ({ createServiceClient }))
vi.mock('@/lib/xendit', () => ({ createXenditInvoice }))
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit,
  clientIp: () => '127.0.0.1',
  tooManyRequests: () => Response.json({ error: 'Terlalu banyak permintaan' }, { status: 429 }),
}))
vi.mock('@/lib/site', () => ({ resolveBaseUrl: () => 'http://localhost' }))
vi.mock('@/lib/plan', () => ({ hasOnTableFeature: () => true }))
vi.mock('@/lib/tableOrderFlow', () => ({
  TABLE_SERVICE_FEE_IDR: 1000,
  tableInvoiceExternalId: (orderId) => `TABLE-${orderId}`,
}))

import { POST } from '@/app/api/on-the-table/orders/route'

const STORE_ID = '123e4567-e89b-12d3-a456-426614174000'
const PRODUCT_ID = '223e4567-e89b-12d3-a456-426614174000'
const PROMO_ID = '323e4567-e89b-12d3-a456-426614174000'
const ORDER_ID = '423e4567-e89b-12d3-a456-426614174000'

const productRow = {
  id: PRODUCT_ID,
  name: 'Kopi',
  price: 10000,
  stock: 10,
  stock_mode: 'DIRECT',
  is_sub_product: false,
}

function promoRow(overrides = {}) {
  return {
    id: PROMO_ID,
    name: 'Diskon Kopi 20%',
    type: 'percent_discount',
    value: 20,
    product_ids: [PRODUCT_ID],
    usage_limit_per_phone: null,
    starts_at: null,
    ends_at: null,
    is_active: true,
    ...overrides,
  }
}

function makeQuery(table, results, capture) {
  const query = {}
  for (const method of ['select', 'eq', 'in', 'order', 'update']) {
    query[method] = vi.fn(() => query)
  }
  query.maybeSingle = vi.fn().mockResolvedValue(results[table]?.maybeSingle ?? { data: null, error: null })
  query.single = vi.fn().mockResolvedValue(results[table]?.single ?? { data: { id: ORDER_ID }, error: null })
  query.insert = vi.fn((payload) => {
    capture.insertPayload = payload
    return query
  })
  query.then = (resolve, reject) =>
    Promise.resolve(results[table]?.thenValue ?? { error: null }).then(resolve, reject)
  return query
}

function setupSupabase({ promo, usage } = {}) {
  const capture = { insertPayload: null }
  const results = {
    stores: {
      maybeSingle: {
        data: { id: STORE_ID, name: 'Kedai Uji', on_table_enabled: true, on_table_until: null },
        error: null,
      },
    },
    products: { thenValue: { data: [productRow], error: null } },
    promos: { maybeSingle: { data: promo ?? promoRow(), error: null } },
    promo_usages: { maybeSingle: { data: usage ?? null, error: null } },
    table_orders: { single: { data: { id: ORDER_ID }, error: null } },
  }
  const supabase = {
    from: vi.fn((table) => makeQuery(table, results, capture)),
  }
  createServiceClient.mockReturnValue(supabase)
  return { supabase, capture }
}

function request(body) {
  return new Request('http://localhost/api/on-the-table/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function xenditOk() {
  return {
    ok: true,
    status: 200,
    json: async () => ({ id: 'inv-1', invoice_url: 'https://pay.example/1' }),
  }
}

const baseBody = {
  storeId: STORE_ID,
  tableNumber: 3,
  items: [{ product_id: PRODUCT_ID, qty: 1 }],
}

describe('POST /api/on-the-table/orders promo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    checkRateLimit.mockResolvedValue({ allowed: true })
    createXenditInvoice.mockResolvedValue(xenditOk())
  })

  it('menolak promo tanpa nomor HP yang valid', async () => {
    const { supabase } = setupSupabase()

    const response = await POST(request({ ...baseBody, promoId: PROMO_ID }))

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: 'Nomor HP wajib diisi untuk menggunakan promo.',
    })
    expect(supabase.from).not.toHaveBeenCalled()
    expect(createXenditInvoice).not.toHaveBeenCalled()
  })

  it('mengurangi amount sebesar diskon promo dan menyimpannya di pesanan', async () => {
    const { capture } = setupSupabase()

    const response = await POST(
      request({ ...baseBody, promoId: PROMO_ID, customerPhone: '+62 812-3456-7890' })
    )

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toMatchObject({ orderId: ORDER_ID, amount: 9000, subtotal: 10000, promoDiscount: 2000, serviceFee: 1000 })
    expect(capture.insertPayload).toMatchObject({
      amount: 9000,
      promo_id: PROMO_ID,
      promo_discount: 2000,
      customer_phone: '081234567890',
    })
    expect(createXenditInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 9000,
        items: expect.arrayContaining([
          { name: 'Promo Diskon Kopi 20%', quantity: 1, price: -2000 },
        ]),
      })
    )
  })

  it('menolak promo yang kuota per nomor HP-nya sudah habis', async () => {
    setupSupabase({
      promo: promoRow({ usage_limit_per_phone: 1 }),
      usage: { usage_count: 1 },
    })

    const response = await POST(
      request({ ...baseBody, promoId: PROMO_ID, customerPhone: '081234567890' })
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: 'Batas penggunaan promo untuk nomor ini sudah tercapai.',
    })
    expect(createXenditInvoice).not.toHaveBeenCalled()
  })

  it('mengulang invoice tanpa baris diskon bila Xendit menolak harga negatif', async () => {
    setupSupabase()
    createXenditInvoice
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error_code: 'VALIDATION_ERROR', message: 'price must be positive' }),
      })
      .mockResolvedValueOnce(xenditOk())

    const response = await POST(
      request({ ...baseBody, promoId: PROMO_ID, customerPhone: '081234567890' })
    )

    expect(response.status).toBe(200)
    expect(createXenditInvoice).toHaveBeenCalledTimes(2)
    const retryItems = createXenditInvoice.mock.calls[1][0].items
    expect(retryItems.every((item) => item.price >= 0)).toBe(true)
    // Nominal yang ditagih tetap setelah diskon.
    expect(createXenditInvoice.mock.calls[1][0].amount).toBe(9000)
  })

  it('tetap membuat pesanan normal tanpa promo', async () => {
    const { capture } = setupSupabase()

    const response = await POST(request(baseBody))

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toMatchObject({ amount: 11000, promoDiscount: 0 })
    expect(capture.insertPayload.promo_id).toBeUndefined()
  })
})
