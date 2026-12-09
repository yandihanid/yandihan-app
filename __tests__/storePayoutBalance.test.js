import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { getStoreBalance, summarizeBalance } from '@/lib/storePayout'

function rpcClient(row) {
  return {
    rpc: vi.fn().mockResolvedValue({ data: [row], error: null }),
  }
}

describe('getStoreBalance (RPC agregasi, migrasi 0029)', () => {
  it('memakai agregat SQL: gross, fee, count, dan periode tanpa menarik baris', async () => {
    const supabase = rpcClient({
      gross: '1500000',
      service_fee: '25000',
      order_count: '1200',
      period_start: '2026-01-01T00:00:00Z',
      period_end: '2026-12-01T00:00:00Z',
    })

    const balance = await getStoreBalance(supabase, 'store-1')

    expect(supabase.rpc).toHaveBeenCalledWith('get_store_unpaid_balance', {
      p_store_id: 'store-1',
    })
    expect(balance).toMatchObject({
      error: null,
      gross: 1500000,
      serviceFee: 25000,
      orderCount: 1200,
      periodStart: '2026-01-01T00:00:00Z',
      periodEnd: '2026-12-01T00:00:00Z',
    })
  })

  it('summarizeBalance memakai orderCount dari RPC, bukan panjang array orders', () => {
    const summary = summarizeBalance(
      { payout_fee_percent: 0, payout_minimum_amount: 10000 },
      { gross: 1500000, serviceFee: 25000, orders: [], orderCount: 1200 }
    )
    expect(summary.orderCount).toBe(1200)
    expect(summary.eligible).toBe(true)
  })

  it('kembali ke penarikan bertahap bila RPC belum terpasang (PGRST202)', async () => {
    const pages = [
      Array.from({ length: 1000 }, () => ({ subtotal: 1000, service_fee: 10, paid_at: '2026-01-01T00:00:00Z' })),
      [{ subtotal: 5000, service_fee: 50, paid_at: '2026-02-01T00:00:00Z' }],
    ]
    let call = 0
    const supabase = {
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'PGRST202', message: 'function not found' },
      }),
      from: vi.fn(() => ({
        select: vi.fn().mockImplementation(() => ({
          eq: vi.fn().mockImplementation(() => ({
            eq: vi.fn().mockImplementation(() => ({
              is: vi.fn().mockImplementation(() => ({
                range: vi.fn().mockResolvedValue({ data: pages[call++] ?? [], error: null }),
              })),
            })),
          })),
        })),
      })),
    }

    const balance = await getStoreBalance(supabase, 'store-1')

    expect(balance.error).toBeNull()
    expect(balance.orderCount).toBe(1001)
    expect(balance.gross).toBe(1000 * 1000 + 5000)
    expect(balance.serviceFee).toBe(1000 * 10 + 50)
    expect(balance.periodStart).toBe('2026-01-01T00:00:00.000Z')
  })
})
