import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { submitTransactionRpc } from '@/lib/transaction'

function supabaseWithRpc(rpcImpl) {
  return { rpc: vi.fn(rpcImpl) }
}

const baseParams = {
  cashierId: 'cashier-1',
  items: [{ product_id: 'product-1', qty: 2 }],
  paymentMethod: 'CASH',
  cashReceived: 20000,
}

describe('submitTransactionRpc error codes', () => {
  it('forwards insufficient_stock with the product detail and remaining stock', async () => {
    const supabase = supabaseWithRpc(async () => ({
      data: [
        {
          ok: false,
          error_code: 'insufficient_stock',
          detail: 'Kopi',
          stock_left: 1,
        },
      ],
      error: null,
    }))

    const result = await submitTransactionRpc(supabase, baseParams)

    expect(result.error).toBe('Stok "Kopi" tidak cukup (tersisa 1).')
    expect(result.errorCode).toBe('insufficient_stock')
  })

  it('maps a serialization failure to a retryable stock_busy code', async () => {
    const supabase = supabaseWithRpc(async () => ({
      data: null,
      error: { code: '40001', message: 'could not serialize access' },
    }))

    const result = await submitTransactionRpc(supabase, baseParams)

    expect(result.error).toMatch(/Stok sedang diubah/)
    expect(result.errorCode).toBe('stock_busy')
  })

  it('does not leak raw database errors for other failures', async () => {
    const supabase = supabaseWithRpc(async () => ({
      data: null,
      error: { code: 'XX000', message: 'internal detail that must not leak' },
    }))

    const result = await submitTransactionRpc(supabase, baseParams)

    expect(result.error).toBe('Gagal mencatat transaksi. Coba lagi.')
    expect(result.error).not.toMatch(/internal detail/)
    expect(result.errorCode).toBe('transaction_failed')
  })
})
