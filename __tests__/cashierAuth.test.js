import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/utils/supabase/service', () => ({ createServiceClient }))

import {
  authorizeCashier,
  createCashierSession,
  hashSessionToken,
  normalizeDeviceId,
  CASHIER_SESSION_COOKIE,
} from '@/lib/cashierAuth'

function request(token = 'store-token', sessionToken = 'valid-session') {
  const headers = new Headers()
  if (token) headers.set('x-cashier-token', token)
  if (sessionToken) {
    headers.set('cookie', `${CASHIER_SESSION_COOKIE}=${sessionToken}`)
  }
  return { headers, cookies: { get: vi.fn((name) => name === CASHIER_SESSION_COOKIE ? { value: sessionToken } : undefined) } }
}

function serviceWithResults(...results) {
  const queue = [...results]
  const query = {}
  for (const method of ['select', 'update', 'eq', 'is', 'delete', 'lt', 'insert']) {
    query[method] = vi.fn(() => query)
  }
  // resolveStoreByToken() mencoba beberapa varian kolom. Kalau queue habis,
  // kembalikan hasil kosong yang valid -- bukan undefined, yang membuat
  // destructuring di findSession() melempar error dan menyamarkan hasil tes.
  const next = async () => queue.shift() ?? { data: null, error: null }
  query.maybeSingle = vi.fn(next)
  query.single = vi.fn(next)

  const supabase = { from: vi.fn(() => query) }
  createServiceClient.mockReturnValue(supabase)
  return { supabase, query }
}

describe('authorizeCashier (session-based auth)', () => {
  beforeEach(() => {
    createServiceClient.mockReset()
  })

  it('requires token header', async () => {
    const result = await authorizeCashier(request(null))
    expect(result).toMatchObject({ status: 400, error: 'Token kasir diperlukan' })
    expect(createServiceClient).not.toHaveBeenCalled()
  })

  it('requires session cookie', async () => {
    const result = await authorizeCashier(request('store-token', null))
    expect(result).toMatchObject({ status: 401, error: 'Sesi kasir berakhir. Silakan masuk kembali.' })
  })

  it('rejects invalid store token', async () => {
    const { query, supabase } = serviceWithResults({ data: null, error: null })
    const result = await authorizeCashier(request('invalid-token', 'session-123'))
    expect(result).toMatchObject({ status: 404, error: 'Link kasir tidak valid' })
    expect(supabase.from).toHaveBeenCalledWith('stores')
  })

  it('rejects expired session', async () => {
    const { query } = serviceWithResults(
      { data: { id: 'store-1', cashier_token: 'store-token' }, error: null }, // resolveStoreByToken
      { data: null, error: null } // findSession (expired)
    )
    const result = await authorizeCashier(request('store-token', 'expired-session'))
    expect(result).toMatchObject({ status: 401, error: 'Sesi kasir berakhir. Silakan masuk kembali.' })
  })

  it('rejects session for different store', async () => {
    const { query } = serviceWithResults(
      { data: { id: 'store-1', cashier_token: 'store-token' }, error: null },
      { data: { token_hash: 'hash', cashier_id: 'cashier-1', store_id: 'other-store', expires_at: new Date(Date.now() + 86400000).toISOString() }, error: null }
    )
    const result = await authorizeCashier(request('store-token', 'session-123'))
    expect(result).toMatchObject({ status: 401, error: 'Sesi kasir berakhir. Silakan masuk kembali.' })
  })

  it('accepts valid session and returns cashier', async () => {
    const sessionHash = hashSessionToken('session-123')
    const { query } = serviceWithResults(
      { data: { id: 'store-1', cashier_token: 'store-token' }, error: null },
      { data: { token_hash: sessionHash, cashier_id: 'cashier-1', store_id: 'store-1', expires_at: new Date(Date.now() + 86400000).toISOString() }, error: null },
      { data: { id: 'cashier-1', name: 'Kasir Test', store_id: 'store-1' }, error: null }
    )

    const result = await authorizeCashier(request('store-token', 'session-123'), 'id, name, store_id')

    expect(result.error).toBeUndefined()
    expect(result.cashier).toEqual({ id: 'cashier-1', name: 'Kasir Test', store_id: 'store-1' })
    expect(result.store.id).toBe('store-1')
    expect(result.session.cashier_id).toBe('cashier-1')
  })

  it('rejects cashier that no longer exists', async () => {
    const sessionHash = hashSessionToken('session-123')
    const { query } = serviceWithResults(
      { data: { id: 'store-1', cashier_token: 'store-token' }, error: null },
      { data: { token_hash: sessionHash, cashier_id: 'cashier-1', store_id: 'store-1', expires_at: new Date(Date.now() + 86400000).toISOString() }, error: null },
      { data: null, error: null }
    )

    const result = await authorizeCashier(request('store-token', 'session-123'))
    expect(result).toMatchObject({ status: 401, error: 'Akun kasir tidak ditemukan. Silakan masuk kembali.' })
  })
})

describe('normalizeDeviceId', () => {
  it('accepts a UUID-like device id and trims whitespace', () => {
    expect(normalizeDeviceId(' 11111111-2222-3333-4444-555555555555 ')).toBe(
      '11111111-2222-3333-4444-555555555555'
    )
  })

  it('rejects missing, short, or malformed values', () => {
    expect(normalizeDeviceId(undefined)).toBeNull()
    expect(normalizeDeviceId(null)).toBeNull()
    expect(normalizeDeviceId(12345678)).toBeNull()
    expect(normalizeDeviceId('short')).toBeNull()
    expect(normalizeDeviceId('contains spaces inside')).toBeNull()
  })
})

describe('createCashierSession (satu sesi aktif per perangkat)', () => {
  const future = () => new Date(Date.now() + 86400000).toISOString()
  const activeRow = (deviceId) => ({
    token_hash: 'old-token-hash',
    cashier_id: 'cashier-1',
    store_id: 'store-1',
    device_id: deviceId,
    expires_at: future(),
    created_at: new Date().toISOString(),
  })

  function sessionService({ activeResults = [{ data: null, error: null }], insertErrors = [] } = {}) {
    const inserts = []
    const eqCalls = []
    const results = [...activeResults]
    const insertQueue = [...insertErrors]
    const supabase = {
      from: vi.fn(() => {
        const query = {}
        query.select = vi.fn(() => query)
        query.gt = vi.fn(() => query)
        query.lt = vi.fn(() => query)
        query.order = vi.fn(() => query)
        query.limit = vi.fn(() => query)
        query.delete = vi.fn(() => query)
        query.eq = vi.fn((...args) => {
          eqCalls.push(args)
          return query
        })
        query.maybeSingle = vi.fn(async () => results.shift() ?? { data: null, error: null })
        query.insert = vi.fn(async (row) => {
          inserts.push(row)
          return { error: insertQueue.shift() ?? null }
        })
        return query
      }),
    }
    return { supabase, inserts, eqCalls }
  }

  const params = { cashierId: 'cashier-1', storeId: 'store-1' }

  it('creates a session bound to this device when none is active', async () => {
    const { supabase, inserts } = sessionService()
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result.token).toBeTruthy()
    expect(result.conflict).toBeUndefined()
    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({ cashier_id: 'cashier-1', device_id: 'device-aaaaaaaa' })
  })

  it('conflicts when another device holds the active session', async () => {
    const { supabase, inserts } = sessionService({
      activeResults: [{ data: activeRow('device-bbbbbbbb'), error: null }],
    })
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result).toMatchObject({ token: null, conflict: true })
    expect(inserts).toHaveLength(0)
  })

  it('conflicts when the active session device is unknown (legacy session)', async () => {
    const { supabase, inserts } = sessionService({
      activeResults: [{ data: activeRow(null), error: null }],
    })
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result).toMatchObject({ token: null, conflict: true })
    expect(inserts).toHaveLength(0)
  })

  it('still enforces one session for legacy clients that send no device id', async () => {
    const { supabase, inserts } = sessionService({
      activeResults: [{ data: activeRow('device-bbbbbbbb'), error: null }],
    })
    const result = await createCashierSession(supabase, params)

    expect(result).toMatchObject({ token: null, conflict: true })
    expect(inserts).toHaveLength(0)
  })

  it('replaces the old session when the same device logs in again', async () => {
    const { supabase, inserts, eqCalls } = sessionService({
      activeResults: [{ data: activeRow('device-aaaaaaaa'), error: null }],
    })
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result.token).toBeTruthy()
    expect(eqCalls).toContainEqual(['token_hash', 'old-token-hash'])
    expect(inserts).toHaveLength(1)
  })

  it('creates a session without device_id for clients that send none', async () => {
    const { supabase, inserts } = sessionService()
    const result = await createCashierSession(supabase, params)

    expect(result.token).toBeTruthy()
    expect(inserts[0]).not.toHaveProperty('device_id')
  })

  it('maps a unique-index violation (concurrent login race) to conflict', async () => {
    const { supabase } = sessionService({
      insertErrors: [{ code: '23505', message: 'duplicate key value' }],
    })
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result).toMatchObject({ token: null, conflict: true })
  })

  it('falls back to inserting without device_id before migration 0031', async () => {
    const { supabase, inserts } = sessionService({
      insertErrors: [
        { code: '42703', message: 'column cashier_sessions.device_id does not exist' },
        null,
      ],
    })
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result.token).toBeTruthy()
    expect(inserts).toHaveLength(2)
    expect(inserts[1]).not.toHaveProperty('device_id')
  })

  it('falls back when the active-session lookup hits the missing column', async () => {
    const { supabase, inserts } = sessionService({
      activeResults: [
        { data: null, error: { code: '42703', message: 'device_id does not exist' } },
        { data: null, error: null },
      ],
    })
    const result = await createCashierSession(supabase, { ...params, deviceId: 'device-aaaaaaaa' })

    expect(result.token).toBeTruthy()
    expect(inserts).toHaveLength(1)
  })
})

describe('hashSessionToken', () => {
  it('returns consistent SHA-256 hash', () => {
    const token = 'test-session-token'
    const hash1 = hashSessionToken(token)
    const hash2 = hashSessionToken(token)
    expect(hash1).toBe(hash2)
    expect(hash1).toHaveLength(64) // 32 bytes = 64 hex chars
  })

  it('returns different hashes for different tokens', () => {
    expect(hashSessionToken('token1')).not.toBe(hashSessionToken('token2'))
  })
})