import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createClient, requireStoreOwnership } = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireStoreOwnership: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({
  NextResponse: { json: (body, init) => Response.json(body, init) },
}))
vi.mock('@/utils/supabase/server', () => ({ createClient }))
vi.mock('@/lib/dal', () => ({ requireStoreOwnership }))

import { DELETE, POST } from '@/app/api/on-the-table/tables/route'

function request(method, body) {
  return new Request('http://localhost/api/on-the-table/tables', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function writeQuery() {
  const query = {}
  query.insert = vi.fn(() => query)
  query.delete = vi.fn(() => query)
  query.select = vi.fn(() => query)
  query.eq = vi.fn(() => query)
  query.single = vi.fn()
  query.maybeSingle = vi.fn()
  return query
}

describe('route meja On the Table', () => {
  let query

  beforeEach(() => {
    vi.clearAllMocks()
    query = writeQuery()
    createClient.mockResolvedValue({ from: vi.fn(() => query) })
    requireStoreOwnership.mockResolvedValue({
      store: { id: 'store-1' },
      error: null,
    })
  })

  it('memangkas dan membatasi label/catatan saat menambah meja', async () => {
    query.single.mockResolvedValue({
      data: { id: 'table-1', table_number: 3 },
      error: null,
    })

    const response = await POST(request('POST', {
      storeId: 'store-1',
      tableNumber: '3',
      label: `  ${'L'.repeat(100)}  `,
      note: `  ${'N'.repeat(200)}  `,
    }))

    expect(response.status).toBe(200)
    expect(query.insert).toHaveBeenCalledWith({
      store_id: 'store-1',
      table_number: 3,
      label: 'L'.repeat(80),
      note: 'N'.repeat(120),
    })
  })

  it('menjelaskan nomor meja yang sudah dipakai', async () => {
    query.single.mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key' },
    })

    const response = await POST(request('POST', {
      storeId: 'store-1',
      tableNumber: 3,
    }))

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'Meja 3 sudah terdaftar.' })
  })

  it('menolak ID meja yang bukan UUID sebelum menyentuh database', async () => {
    const response = await DELETE(request('DELETE', {
      storeId: 'store-1',
      id: 'bukan-uuid',
    }))

    expect(response.status).toBe(400)
    expect(createClient).not.toHaveBeenCalled()
  })

  it('mengembalikan 404 kalau meja yang dihapus tidak ada', async () => {
    query.maybeSingle.mockResolvedValue({ data: null, error: null })

    const response = await DELETE(request('DELETE', {
      storeId: 'store-1',
      id: '11111111-1111-4111-8111-111111111111',
    }))

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Meja tidak ditemukan' })
  })
})
