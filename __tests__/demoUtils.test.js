import { describe, expect, it } from 'vitest'
import {
  cartItemCount,
  cartLines,
  cartTotal,
  formatDemoClock,
  quickCashAmounts,
  revenueByCategory,
  revenueByMethod,
  summarizeItems,
  buildTransactionId,
  buildQueueNumber,
} from '@/components/demo/demoUtils'
import { INITIAL_PRODUCTS, INITIAL_TRANSACTIONS } from '@/components/demo/demoData'

describe('demo helpers', () => {
  const products = [
    { id: 'a', name: 'Nasi Goreng', category: 'Makanan', price: 28000, stock: 5 },
    { id: 'b', name: 'Es Teh', category: 'Minuman', price: 6000, stock: 10 },
  ]

  it('builds cart lines and totals only from known products', () => {
    const lines = cartLines(
      [
        { productId: 'a', qty: 2 },
        { productId: 'hilang', qty: 3 },
        { productId: 'b', qty: 1 },
      ],
      products
    )
    expect(lines).toHaveLength(2)
    expect(cartItemCount(lines)).toBe(3)
    expect(cartTotal(lines)).toBe(62000)
  })

  it('suggests quick cash amounts above the total', () => {
    expect(quickCashAmounts(0)).toEqual([])
    expect(quickCashAmounts(34000)).toEqual([34000, 50000, 100000])
    expect(quickCashAmounts(50000)).toEqual([50000, 100000, 200000])
    expect(quickCashAmounts(150000)).toEqual([150000, 200000])
  })

  it('aggregates revenue by category and payment method', () => {
    const transactions = INITIAL_TRANSACTIONS
    const categories = revenueByCategory(transactions)
    // sum of line totals across all transactions
    const itemTotalSum = INITIAL_TRANSACTIONS.reduce((sum, tx) => {
      const rows = tx.transaction_items || tx.items || []
      return sum + rows.reduce((s, r) => s + r.line_total, 0)
    }, 0)
    expect(categories.reduce((sum, row) => sum + row.amount, 0)).toBe(itemTotalSum)
    const methods = revenueByMethod(transactions)
    expect(methods.cash + methods.qris).toBe(
      transactions.reduce((sum, tx) => sum + (tx.amount || 0), 0)
    )
  })

  it('summarizes transaction items for the dashboard table', () => {
    expect(summarizeItems([])).toBe('-')
    expect(summarizeItems([{ name: 'Kopi', qty: 2 }])).toBe('Kopi ×2')
    expect(
      summarizeItems([
        { name: 'Nasi Goreng', qty: 1 },
        { name: 'Es Teh', qty: 2 },
      ])
    ).toBe('Nasi Goreng + 2 item lain')
  })

  it('formats WIB clock as HH.mm', () => {
    expect(formatDemoClock(new Date('2026-12-30T03:05:00Z'))).toBe('10.05')
  })

  it('keeps initial products and transactions internally consistent', () => {
    expect(INITIAL_PRODUCTS.every((product) => product.price > 0 && product.stock > 0)).toBe(true)
    expect(
      INITIAL_TRANSACTIONS.every((tx) => {
        const rows = tx.transaction_items || tx.items || []
        return rows.every((r) => r.line_total > 0) && (tx.amount || 0) >= 0
      })
    ).toBe(true)

    const total = INITIAL_TRANSACTIONS.reduce((sum, tx) => sum + (tx.amount || 0), 0)
    const cash = INITIAL_TRANSACTIONS.filter((tx) => tx.payment_method === 'CASH')
    expect(
      cash.every((tx) =>
        tx.cashReceived === 0 ? tx.change === 0 : tx.change === tx.cashReceived - tx.amount
      )
    ).toBe(true)
    expect(total).toBeGreaterThan(0)
  })

  it('builds transaction ID with correct format', () => {
    expect(buildTransactionId(1)).toBe('DEMO0001-0000-4000-8000-000000000001')
    expect(buildTransactionId(12)).toBe('DEMO0012-0000-4000-8000-000000000012')
  })

  it('builds queue number with correct format', () => {
    expect(buildQueueNumber(1)).toBe('A-001')
    expect(buildQueueNumber(12)).toBe('A-012')
  })
})