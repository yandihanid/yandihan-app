import { describe, expect, it } from 'vitest'
import {
  MAX_PRODUCT_IMAGE_LENGTH,
  parseProductImage,
  parseProductType,
  splitProducts,
} from '@/lib/catalog'

describe('catalog helpers', () => {
  it('accepts only the public product type enum', () => {
    expect(parseProductType(' MAIN ')).toBe('main')
    expect(parseProductType('sub')).toBe('sub')
    expect(parseProductType('addon')).toBeNull()
  })

  it('splits catalog rows and treats legacy rows as main products', () => {
    const products = [
      { id: 'main', is_sub_product: false },
      { id: 'sub', is_sub_product: true },
      { id: 'legacy' },
    ]

    expect(splitProducts(products)).toEqual({
      main: [products[0], products[2]],
      sub: [products[1]],
    })
  })

  it('validates product images before they reach the shared catalog', () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='
    expect(parseProductImage('')).toEqual({ imageUrl: null, error: null })
    expect(parseProductImage(png)).toEqual({ imageUrl: png, error: null })
    expect(parseProductImage('https://cdn.example.test/produk.jpg').error).toBeNull()
    expect(parseProductImage('data:text/html;base64,PHNjcmlwdD4=').error).toMatch(/format foto/i)
    expect(parseProductImage('bukan-foto').error).toBeTruthy()
    expect(
      parseProductImage(`data:image/png;base64,${'A'.repeat(MAX_PRODUCT_IMAGE_LENGTH)}`).error
    ).toMatch(/besar/i)
  })
})
