import { describe, expect, it } from 'vitest'

import {
  normalizePromoProductIds,
  parsePromoDate,
  parsePromoUsageLimit,
  parsePromoValue,
  promoDiscountForItems,
  promoStatus,
  promoSubtotalForItems,
  validatePromoWindow,
} from '@/lib/promo'

const ID_A = '123e4567-e89b-12d3-a456-426614174000'
const ID_B = '223e4567-e89b-12d3-a456-426614174000'

describe('promo validation', () => {
  it('deduplicates product ids instead of rejecting a valid promo', () => {
    expect(normalizePromoProductIds([ID_A, ID_A, ID_B])).toEqual({
      ids: [ID_A, ID_B],
      error: null,
    })
  })

  it('rejects empty or non-uuid product lists', () => {
    expect(normalizePromoProductIds([]).error).toBeTruthy()
    expect(normalizePromoProductIds([ID_A, 'bukan-uuid']).error).toMatch(/id produk/i)
  })

  it('rejects NaN and negative promo values', () => {
    expect(parsePromoValue('fixed_price', 'abc').error).toBeTruthy()
    expect(parsePromoValue('fixed_price', -1).error).toBeTruthy()
    expect(parsePromoValue('percent_discount', 101).error).toMatch(/100/)
    expect(parsePromoValue('percent_discount', 20)).toEqual({ value: 20, error: null })
  })

  it('accepts only positive integer usage limits', () => {
    expect(parsePromoUsageLimit('3')).toEqual({ provided: true, value: 3, error: null })
    expect(parsePromoUsageLimit(null)).toEqual({ provided: true, value: null, error: null })
    expect(parsePromoUsageLimit('1.5').error).toBeTruthy()
    expect(parsePromoUsageLimit('0').error).toBeTruthy()
  })

  it('parses valid dates and rejects garbage', () => {
    const valid = parsePromoDate('2026-12-06T10:30:00+07:00', 'Tanggal mulai')
    expect(valid.error).toBeNull()
    expect(valid.iso).toBe('2026-12-06T03:30:00.000Z')

    expect(parsePromoDate('', 'Tanggal mulai')).toEqual({
      provided: true,
      iso: null,
      error: null,
    })
    expect(parsePromoDate('bukan tanggal', 'Tanggal mulai').error).toBeTruthy()
  })

  it('requires the end date to be after the start date', () => {
    expect(validatePromoWindow(null, null)).toBeNull()
    expect(
      validatePromoWindow('2026-12-06T00:00:00.000Z', '2026-12-05T00:00:00.000Z')
    ).toMatch(/setelah/i)
  })

  it('hitung diskon persen hanya dari produk promo dan dibulatkan seperti RPC', () => {
    const promo = { type: 'percent_discount', value: 20, product_ids: [ID_A] }
    const items = [
      { product_id: ID_A, qty: 2, price: 10000 },
      { product_id: ID_B, qty: 1, price: 5000 },
    ]
    expect(promoSubtotalForItems(promo, items)).toBe(20000)
    expect(promoDiscountForItems(promo, items)).toBe(4000)

    const rounding = { type: 'percent_discount', value: 15, product_ids: [ID_A] }
    expect(promoDiscountForItems(rounding, [{ productId: ID_A, qty: 1, price: 9999 }])).toBe(1500)
  })

  it('hitung harga fix sebagai selisih subtotal promo, tidak pernah negatif', () => {
    const promo = { type: 'fixed_price', value: 8000, product_ids: [ID_A] }
    const items = [{ product_id: ID_A, qty: 1, price: 10000 }]
    expect(promoDiscountForItems(promo, items)).toBe(2000)

    const expensive = { type: 'fixed_price', value: 15000, product_ids: [ID_A] }
    expect(promoDiscountForItems(expensive, items)).toBe(0)
  })

  it('batasi diskon pada cap pemanggil dan abaikan tambahan/sub-produk', () => {
    const promo = { type: 'percent_discount', value: 50, product_ids: [ID_A] }
    const items = [{ product_id: ID_A, qty: 1, price: 10000, subs: [{ product_id: ID_A, qty: 1, price: 10000 }] }]
    expect(promoDiscountForItems(promo, items, 3000)).toBe(3000)
    expect(promoDiscountForItems(promo, [], 3000)).toBe(0)
    expect(promoDiscountForItems(null, items)).toBe(0)
    // Sub saja (produk utama tidak ikut promo) tidak menghasilkan diskon.
    expect(
      promoDiscountForItems(promo, [
        { product_id: ID_B, qty: 1, price: 10000, subs: [{ product_id: ID_A, qty: 3, price: 10000 }] },
      ])
    ).toBe(0)
  })

  it('derives a status the owner can understand', () => {
    const now = Date.parse('2026-12-06T00:00:00.000Z')
    expect(promoStatus({ is_active: false }, now).key).toBe('inactive')
    expect(promoStatus({ is_active: true, starts_at: '2026-12-07T00:00:00.000Z' }, now).key).toBe('scheduled')
    expect(promoStatus({ is_active: true, ends_at: '2026-12-05T00:00:00.000Z' }, now).key).toBe('expired')
    expect(promoStatus({ is_active: true }, now).key).toBe('active')
  })
})
