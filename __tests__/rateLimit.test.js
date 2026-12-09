import { describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@/utils/supabase/service', () => ({
  createServiceClient: () => ({ rpc }),
}))

import { checkRateLimit } from '@/lib/rateLimit'

describe('checkRateLimit degraded behavior', () => {
  it('fail-open secara default saat RPC gagal (jalur pembayaran)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '08006', message: 'db down' } })
    await expect(checkRateLimit('bucket:x')).resolves.toMatchObject({ allowed: true })
  })

  it('fail-closed untuk endpoint auth saat RPC gagal', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '08006', message: 'db down' } })
    await expect(
      checkRateLimit('bucket:login', { failClosed: true, windowSeconds: 300 })
    ).resolves.toMatchObject({ allowed: false, retryAfter: 300 })
  })

  it('fail-closed juga saat client melempar error', async () => {
    rpc.mockRejectedValue(new Error('network'))
    await expect(
      checkRateLimit('bucket:login', { failClosed: true, windowSeconds: 60 })
    ).resolves.toMatchObject({ allowed: false })
    await expect(checkRateLimit('bucket:pay')).resolves.toMatchObject({ allowed: true })
  })

  it('menolak saat kuota habis (perilaku normal tidak berubah)', async () => {
    rpc.mockResolvedValue({
      data: [{ allowed: false, retry_after_seconds: 42 }],
      error: null,
    })
    await expect(checkRateLimit('bucket:x')).resolves.toMatchObject({
      allowed: false,
      retryAfter: 42,
    })
  })
})
