import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import {
  createReceiptDisplayUrl,
  receiptDisplayUrls,
  receiptStoragePath,
} from '@/lib/receipts'

const PATH = 'store-1/11111111-1111-4111-8111-111111111111.jpg'
const PUBLIC_URL = `https://example.supabase.co/storage/v1/object/public/receipts/${PATH}`
const SIGNED_URL = `https://example.supabase.co/storage/v1/object/sign/receipts/${PATH}?token=abc`

function fakeSupabase({ signedUrl = 'https://signed.test/receipt.jpg', error = null, throwOnSign = false } = {}) {
  const createSignedUrl = vi.fn(async () => {
    if (throwOnSign) throw new Error('storage unavailable')
    return { data: signedUrl ? { signedUrl } : null, error }
  })
  const createSignedUrls = vi.fn(async (paths) => ({
    data: paths.map((path) => ({
      path,
      signedUrl: error ? null : `https://signed.test/${path}`,
      error: error ? { message: 'Ops' } : null,
    })),
    error,
  }))
  const from = vi.fn(() => ({ createSignedUrl, createSignedUrls }))
  return { supabase: { storage: { from } }, from, createSignedUrl, createSignedUrls }
}

describe('receiptStoragePath', () => {
  it('mengembalikan path mentah apa adanya', () => {
    expect(receiptStoragePath(PATH)).toBe(PATH)
    expect(receiptStoragePath({ receipt_path: PATH })).toBe(PATH)
  })

  it('mengekstrak path dari URL publik lama dan URL signed lama', () => {
    expect(receiptStoragePath(PUBLIC_URL)).toBe(PATH)
    expect(receiptStoragePath(SIGNED_URL)).toBe(PATH)
    expect(receiptStoragePath({ receipt_url: PUBLIC_URL })).toBe(PATH)
  })

  it('mendahulukan receipt_path daripada receipt_url', () => {
    expect(receiptStoragePath({ receipt_path: PATH, receipt_url: PUBLIC_URL })).toBe(PATH)
  })

  it('mengembalikan null untuk nilai kosong', () => {
    expect(receiptStoragePath(null)).toBeNull()
    expect(receiptStoragePath(undefined)).toBeNull()
    expect(receiptStoragePath({})).toBeNull()
    expect(receiptStoragePath({ receipt_path: '', receipt_url: '' })).toBeNull()
  })
})

describe('createReceiptDisplayUrl', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('menandatangani path lewat bucket receipts', async () => {
    const { supabase, from, createSignedUrl } = fakeSupabase()

    await expect(createReceiptDisplayUrl(supabase, { receipt_path: PATH })).resolves.toBe(
      'https://signed.test/receipt.jpg',
    )
    expect(from).toHaveBeenCalledWith('receipts')
    expect(createSignedUrl).toHaveBeenCalledWith(PATH, 3600)
  })

  it('jatuh ke URL http lama bila penandatangan gagal', async () => {
    const { supabase } = fakeSupabase({ signedUrl: null, error: { code: '404', message: 'Not found' } })

    await expect(createReceiptDisplayUrl(supabase, { receipt_url: PUBLIC_URL })).resolves.toBe(PUBLIC_URL)
  })

  it('mengembalikan null bila penandatangan gagal dan tidak ada URL http lama', async () => {
    const { supabase } = fakeSupabase({ signedUrl: null, error: { code: '500', message: 'Ops' } })

    await expect(createReceiptDisplayUrl(supabase, { receipt_path: PATH })).resolves.toBeNull()
  })

  it('mengembalikan null bila storage melempar error dan hanya ada path', async () => {
    const { supabase } = fakeSupabase({ throwOnSign: true })

    await expect(createReceiptDisplayUrl(supabase, { receipt_path: PATH })).resolves.toBeNull()
  })

  it('tidak memanggil storage bila tidak ada bukti', async () => {
    const { supabase, from } = fakeSupabase()

    await expect(createReceiptDisplayUrl(supabase, { receipt_url: null })).resolves.toBeNull()
    expect(from).not.toHaveBeenCalled()
  })
})

describe('receiptDisplayUrls', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('menandatangani banyak bukti sekaligus dengan path yang didedupe', async () => {
    const { supabase, createSignedUrls } = fakeSupabase()

    const result = await receiptDisplayUrls(supabase, [
      { id: 'tx-1', receipt_path: PATH },
      { id: 'tx-2', receipt_url: PUBLIC_URL },
      { id: 'tx-3', receipt_url: null },
    ])

    expect(createSignedUrls).toHaveBeenCalledWith([PATH], 3600)
    expect(result.get('tx-1')).toBe(`https://signed.test/${PATH}`)
    expect(result.get('tx-2')).toBe(`https://signed.test/${PATH}`)
    expect(result.has('tx-3')).toBe(false)
  })

  it('memakai URL http lama sebagai fallback per baris bila signed gagal', async () => {
    const { supabase } = fakeSupabase({ error: { code: '500', message: 'Ops' } })

    const result = await receiptDisplayUrls(supabase, [
      { id: 'tx-1', receipt_url: PUBLIC_URL },
      { id: 'tx-2', receipt_path: PATH },
    ])

    expect(result.get('tx-1')).toBe(PUBLIC_URL)
    expect(result.has('tx-2')).toBe(false)
  })

  it('tidak memanggil storage bila tidak ada bukti sama sekali', async () => {
    const { supabase, from } = fakeSupabase()

    await expect(receiptDisplayUrls(supabase, [{ id: 'tx-1' }])).resolves.toEqual(new Map())
    expect(from).not.toHaveBeenCalled()
  })
})
