import { beforeEach, describe, expect, it, vi } from 'vitest'

const { checkRateLimit, createServiceClient, verifyXenditCallbackToken } = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  createServiceClient: vi.fn(),
  verifyXenditCallbackToken: vi.fn(),
}))

vi.mock('next/server', () => ({
  NextResponse: { json: (body, init) => Response.json(body, init) },
}))
vi.mock('@/lib/xendit', () => ({ verifyXenditCallbackToken }))
vi.mock('@/utils/supabase/service', () => ({ createServiceClient }))
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit,
  clientIp: () => '203.0.113.7',
  tooManyRequests: () => Response.json({ error: 'Terlalu banyak permintaan' }, { status: 429 }),
}))

import { POST } from '@/app/api/payment/xendit/disbursement-callback/route'

function request(body, token = 'token-benar') {
  return new Request('http://localhost/api/payment/xendit/disbursement-callback', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { 'x-callback-token': token } : {}),
    },
    body: JSON.stringify(body),
  })
}

function payoutQuery() {
  const query = {}
  query.select = vi.fn(() => query)
  query.eq = vi.fn(() => query)
  query.update = vi.fn(() => query)
  query.maybeSingle = vi.fn()
  return query
}

describe('callback pencairan Xendit', () => {
  let query

  beforeEach(() => {
    vi.clearAllMocks()
    query = payoutQuery()
    createServiceClient.mockReturnValue({ from: vi.fn(() => query) })
    verifyXenditCallbackToken.mockReturnValue(true)
    checkRateLimit.mockResolvedValue({ allowed: true })
  })

  it('menolak percobaan berlebihan sebelum membaca body', async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfter: 30 })

    const response = await POST(request({ external_id: 'PAYOUT-1', status: 'DISBURSED' }))

    expect(response.status).toBe(429)
    expect(verifyXenditCallbackToken).not.toHaveBeenCalled()
    expect(createServiceClient).not.toHaveBeenCalled()
  })

  it('menolak token callback yang salah', async () => {
    verifyXenditCallbackToken.mockReturnValue(false)

    const response = await POST(request({ external_id: 'PAYOUT-1', status: 'DISBURSED' }))

    expect(response.status).toBe(401)
    expect(createServiceClient).not.toHaveBeenCalled()
  })

  it('menandai pencairan lunas lalu mengembalikan status terbaru', async () => {
    query.maybeSingle
      .mockResolvedValueOnce({
        data: { id: 'payout-1', status: 'submitted' },
        error: null,
      })
      .mockResolvedValueOnce({ data: { status: 'paid' }, error: null })

    const response = await POST(request({
      external_id: 'PAYOUT-1',
      status: 'DISBURSED',
      failure_reason: 'tidak dipakai',
    }))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'paid', message: 'Diperbarui' })
    expect(query.update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'paid',
      failure_reason: null,
    }))
  })

  it('mengembalikan 500 kalau update database gagal supaya Xendit mengulang', async () => {
    query.maybeSingle
      .mockResolvedValueOnce({
        data: { id: 'payout-1', status: 'submitted' },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'XX000', message: 'database down' },
      })

    const response = await POST(request({ external_id: 'PAYOUT-1', status: 'DISBURSED' }))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Gagal memperbarui status pencairan' })
  })

  it('mengabaikan callback duplikat untuk pencairan yang sudah selesai', async () => {
    query.maybeSingle.mockResolvedValueOnce({
      data: { id: 'payout-1', status: 'paid' },
      error: null,
    })

    const response = await POST(request({ external_id: 'PAYOUT-1', status: 'DISBURSED' }))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'paid', message: 'Sudah diproses' })
    expect(query.update).not.toHaveBeenCalled()
  })

  it('tidak mengubah status untuk PENDING atau status tak dikenal', async () => {
    query.maybeSingle
      .mockResolvedValueOnce({ data: { id: 'payout-1', status: 'submitted' }, error: null })
      .mockResolvedValueOnce({ data: { id: 'payout-1', status: 'submitted' }, error: null })

    const pending = await POST(request({ external_id: 'PAYOUT-1', status: 'PENDING' }))
    const unknown = await POST(request({ external_id: 'PAYOUT-1', status: 'REVERSED' }))

    expect(await pending.json()).toEqual({ status: 'submitted', message: 'Masih diproses' })
    expect(await unknown.json()).toEqual({ status: 'submitted', message: 'Status tidak dikenal' })
    expect(query.update).not.toHaveBeenCalled()
  })
})
