import { describe, expect, it } from 'vitest'
import { buildReceiptEscPos } from '@/lib/bluetoothPrinter'

function decode(bytes) {
  return Buffer.from(bytes).toString('latin1')
}

describe('buildReceiptEscPos promo', () => {
  it('menampilkan baris Promo terpisah dari Diskon loyalitas', () => {
    const text = decode(
      buildReceiptEscPos({
        storeName: 'Toko QA',
        items: [{ name: 'Kopi', qty: 1, unit_price: 20000, line_total: 20000 }],
        subtotal: 20000,
        discount: 2000,
        promoDiscount: 5000,
        promoName: 'HEMAT10',
        total: 13000,
        paymentMethod: 'CASH',
      }),
    )

    expect(text).toContain('Diskon:   -Rp 2.000')
    expect(text).toContain('Promo (HEMAT10): -Rp 5.000')
    expect(text).toContain('Total:    Rp 13.000')
  })

  it('tidak menampilkan baris Promo bila tidak ada diskon promo', () => {
    const text = decode(
      buildReceiptEscPos({
        storeName: 'Toko QA',
        items: [{ name: 'Kopi', qty: 1, unit_price: 20000, line_total: 20000 }],
        subtotal: 20000,
        discount: 2000,
        total: 18000,
        paymentMethod: 'CASH',
      }),
    )

    expect(text).toContain('Diskon:   -Rp 2.000')
    expect(text).not.toContain('Promo')
  })
})
