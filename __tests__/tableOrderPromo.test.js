import { beforeEach, describe, expect, it, vi } from 'vitest'

const { submitTransactionRpc } = vi.hoisted(() => ({
  submitTransactionRpc: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/transaction', () => ({ submitTransactionRpc }))
vi.mock('@/lib/xendit', () => ({
  isXenditPaidStatus: (invoice) => invoice?.status === 'PAID' || invoice?.status === 'SETTLED',
}))

import { settleTableOrder } from '@/lib/tableOrderFlow'

const PROMO_ID = '123e4567-e89b-12d3-a456-426614174000'
const ORDER_ID = '223e4567-e89b-12d3-a456-426614174000'

function paidOrder(overrides = {}) {
  return {
    id: ORDER_ID,
    store_id: 'store-1',
    status: 'pending',
    table_number: 3,
    amount: 9000,
    service_fee: 1000,
    items: [{ product_id: 'product-1', qty: 1, subs: [] }],
    promo_id: PROMO_ID,
    promo_discount: 2000,
    customer_phone: '081234567890',
    xendit_invoice_id: 'inv-1',
    ...overrides,
  }
}

const paidInvoice = { id: 'inv-1', amount: 9000, status: 'PAID', invoice_url: 'https://pay.example/1' }

function fakeSupabase() {
  const cashierQuery = {}
  for (const method of ['select', 'eq']) cashierQuery[method] = vi.fn(() => cashierQuery)
  cashierQuery.limit = vi.fn().mockResolvedValue({ data: [{ id: 'cashier-virtual' }], error: null })

  const updateQuery = {}
  updateQuery.update = vi.fn(() => updateQuery)
  updateQuery.eq = vi.fn().mockResolvedValue({ error: null })

  const rpc = vi.fn().mockResolvedValue({ data: { ok: true, queue_number: 7 }, error: null })

  return {
    supabase: {
      from: vi.fn((table) => (table === 'cashiers' ? cashierQuery : updateQuery)),
      rpc,
    },
    rpc,
  }
}

const successTx = { success: true, transactionId: 'tx-1', queueNumber: 3 }

describe('settleTableOrder promo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('meneruskan promo_id dan nomor HP pesanan ke submitTransactionRpc', async () => {
    const { supabase, rpc } = fakeSupabase()
    submitTransactionRpc.mockResolvedValue(successTx)

    const result = await settleTableOrder(supabase, paidOrder(), paidInvoice)

    expect(result).toEqual({ status: 'paid', queueNumber: 7, transactionId: 'tx-1' })
    expect(submitTransactionRpc).toHaveBeenCalledTimes(1)
    expect(submitTransactionRpc).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        promoId: PROMO_ID,
        customerPhone: '081234567890',
        clientTxId: ORDER_ID,
      })
    )
    expect(rpc).toHaveBeenCalledWith(
      'finalize_table_order_settlement',
      expect.objectContaining({ p_amount: 9000 })
    )
  })

  it('mengulang sekali tanpa promo bila promo gagal dipakai', async () => {
    const { supabase } = fakeSupabase()
    submitTransactionRpc
      .mockResolvedValueOnce({ error: 'Batas penggunaan promo tercapai', errorCode: 'promo_quota_exceeded' })
      .mockResolvedValueOnce(successTx)

    const result = await settleTableOrder(supabase, paidOrder(), paidInvoice)

    expect(result.status).toBe('paid')
    expect(submitTransactionRpc).toHaveBeenCalledTimes(2)
    expect(submitTransactionRpc.mock.calls[1][1]).toMatchObject({
      promoId: null,
      customerPhone: null,
    })
  })

  it('tidak mengulang tanpa promo untuk kegagalan non-promo', async () => {
    const { supabase } = fakeSupabase()
    submitTransactionRpc.mockResolvedValue({
      error: 'Stok "Kopi" tidak cukup (tersisa 0).',
      errorCode: 'insufficient_stock',
    })

    const result = await settleTableOrder(supabase, paidOrder(), paidInvoice)

    expect(result).toEqual({ status: 'failed', error: 'Stok "Kopi" tidak cukup (tersisa 0).' })
    expect(submitTransactionRpc).toHaveBeenCalledTimes(1)
  })

  it('tidak mengirim promo untuk pesanan tanpa promo', async () => {
    const { supabase } = fakeSupabase()
    submitTransactionRpc.mockResolvedValue(successTx)

    const result = await settleTableOrder(
      supabase,
      paidOrder({ promo_id: null, promo_discount: 0, customer_phone: null }),
      paidInvoice
    )

    expect(result.status).toBe('paid')
    expect(submitTransactionRpc).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ promoId: null, customerPhone: null })
    )
  })
})
