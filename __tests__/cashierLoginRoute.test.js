import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createServiceClient, checkRateLimit } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
  checkRateLimit: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({
  // NextResponse asli tidak tersedia lengkap di vitest; fake ini cukup untuk
  // kontrak route login: status, body JSON, dan cookie sesi.
  NextResponse: {
    json: (body, init = {}) => {
      const headers = new Headers(init.headers || {})
      return {
        status: init.status ?? 200,
        headers,
        cookies: {
          set: (name, value) => headers.append('set-cookie', `${name}=${value}`),
        },
        json: async () => body,
      }
    },
  },
}))
vi.mock('@/utils/supabase/service', () => ({ createServiceClient }))
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit,
  tooManyRequests: () => ({ status: 429, json: async () => ({ error: 'Terlalu banyak' }) }),
  clientIp: () => '127.0.0.1',
}))

import { POST } from '@/app/api/cashier/login/route'
import { hashPassword } from '@/lib/password'

const PASSWORD_HASH = hashPassword('kasir123')
const DEVICE_A = 'device-aaaaaaaa'
const DEVICE_B = 'device-bbbbbbbb'

function makeFakeSupabase({ activeSession = null } = {}) {
  const inserts = []
  const eqCalls = []
  const storeRow = { id: 'store-1', name: 'Toko QA' }
  const cashierRow = {
    id: 'cashier-1',
    name: 'Kasir QA',
    username: 'kasir-qa',
    password_hash: PASSWORD_HASH,
  }

  const supabase = {
    from: vi.fn((table) => {
      const query = {}
      query.select = vi.fn(() => query)
      query.eq = vi.fn((...args) => {
        eqCalls.push([table, ...args])
        return query
      })
      query.ilike = vi.fn(() => query)
      query.gt = vi.fn(() => query)
      query.lt = vi.fn(() => query)
      query.order = vi.fn(() => query)
      query.limit = vi.fn(() => query)
      query.delete = vi.fn(() => query)
      query.insert = vi.fn(async (row) => {
        inserts.push(row)
        return { error: null }
      })
      query.maybeSingle = vi.fn(async () => {
        if (table === 'stores') return { data: storeRow, error: null }
        if (table === 'cashiers') return { data: cashierRow, error: null }
        if (table === 'cashier_sessions') return { data: activeSession, error: null }
        return { data: null, error: null }
      })
      return query
    }),
  }
  return { supabase, inserts, eqCalls }
}

function activeSession(deviceId) {
  return {
    token_hash: 'old-token-hash',
    cashier_id: 'cashier-1',
    store_id: 'store-1',
    device_id: deviceId,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    created_at: new Date().toISOString(),
  }
}

function loginRequest(overrides = {}) {
  return {
    json: async () => ({
      token: 'store-token',
      username: 'kasir-qa',
      password: 'kasir123',
      deviceId: DEVICE_A,
      ...overrides,
    }),
  }
}

describe('POST /api/cashier/login (satu perangkat per akun kasir)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    checkRateLimit.mockResolvedValue({ allowed: true })
  })

  it('logs in and binds the session to this device when no session is active', async () => {
    const fake = makeFakeSupabase()
    createServiceClient.mockReturnValue(fake.supabase)

    const response = await POST(loginRequest())

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true, cashier: { id: 'cashier-1' } })
    expect(response.headers.get('set-cookie')).toContain('yandihan_cashier_session=')
    expect(fake.inserts).toHaveLength(1)
    expect(fake.inserts[0]).toMatchObject({ cashier_id: 'cashier-1', device_id: DEVICE_A })
  })

  it('rejects login from a second device while the first is still logged in', async () => {
    const fake = makeFakeSupabase({ activeSession: activeSession(DEVICE_B) })
    createServiceClient.mockReturnValue(fake.supabase)

    const response = await POST(loginRequest())

    expect(response.status).toBe(409)
    const body = await response.json()
    expect(body.code).toBe('session_active_elsewhere')
    expect(body.error).toMatch(/perangkat lain/)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(fake.inserts).toHaveLength(0)
  })

  it('does not leak the conflict to a request with a wrong password', async () => {
    const fake = makeFakeSupabase({ activeSession: activeSession(DEVICE_B) })
    createServiceClient.mockReturnValue(fake.supabase)

    const response = await POST(loginRequest({ password: 'salah12345' }))

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'Username atau kata sandi salah.' })
    expect(fake.inserts).toHaveLength(0)
  })

  it('allows the same device to log in again, replacing its old session', async () => {
    const fake = makeFakeSupabase({ activeSession: activeSession(DEVICE_A) })
    createServiceClient.mockReturnValue(fake.supabase)

    const response = await POST(loginRequest())

    expect(response.status).toBe(200)
    expect(fake.eqCalls).toContainEqual(['cashier_sessions', 'token_hash', 'old-token-hash'])
    expect(fake.inserts).toHaveLength(1)
  })

  it('still logs in a legacy client that sends no device id, when the slot is free', async () => {
    const fake = makeFakeSupabase()
    createServiceClient.mockReturnValue(fake.supabase)

    const response = await POST(loginRequest({ deviceId: undefined }))

    expect(response.status).toBe(200)
    expect(fake.inserts[0]).not.toHaveProperty('device_id')
  })

  it('rejects a malformed device id', async () => {
    const fake = makeFakeSupabase()
    createServiceClient.mockReturnValue(fake.supabase)

    const response = await POST(loginRequest({ deviceId: 'x' }))

    expect(response.status).toBe(400)
    expect(fake.inserts).toHaveLength(0)
  })
})
