import { describe, expect, it } from 'vitest'

import { listHref, parsePage, readParam, sanitizeSearch } from '@/lib/listing'

describe('daftar server-side', () => {
  it('membaca searchParam string dan array tanpa meneruskan tipe aneh', () => {
    expect(readParam({ q: 'kopi' }, 'q')).toBe('kopi')
    expect(readParam({ q: ['kopi', 'teh'] }, 'q')).toBe('kopi')
    expect(readParam({ q: { evil: true } }, 'q')).toBe('')
    expect(readParam(undefined, 'q')).toBe('')
  })

  it('membaca searchParam dari URLSearchParams', () => {
    const params = new URLSearchParams('page=3&q=susu')
    expect(readParam(params, 'page')).toBe('3')
    expect(readParam(params, 'q')).toBe('susu')
  })

  it('menjaga nomor halaman tetap bilangan bulat yang wajar', () => {
    expect(parsePage(undefined)).toBe(1)
    expect(parsePage(' 7 ')).toBe(7)
    expect(parsePage('0')).toBe(1)
    expect(parsePage('-2')).toBe(1)
    expect(parsePage('1.5')).toBe(1)
    expect(parsePage('abc')).toBe(1)
    expect(parsePage('999999999999')).toBe(1_000_000)
  })

  it('membersihkan wildcard dan karakter kontrol dari kata kunci', () => {
    expect(sanitizeSearch('  Kopi   Susu  ')).toBe('Kopi Susu')
    expect(sanitizeSearch('100% gula_aren\\manis')).toBe('100 gula aren manis')
    expect(sanitizeSearch('Teh\u0000Botol')).toBe('Teh Botol')
    expect(sanitizeSearch('Kopi (Susu)')).toBe('Kopi (Susu)')
  })

  it('membatasi panjang kata kunci', () => {
    expect(sanitizeSearch('a'.repeat(200))).toHaveLength(80)
    expect(sanitizeSearch('a'.repeat(200), 12)).toHaveLength(12)
  })

  it('membangun URL daftar tanpa parameter kosong dan tanpa page=1', () => {
    expect(listHref('/dashboard/produk')).toBe('/dashboard/produk')
    expect(listHref('/dashboard/produk', {}, 1)).toBe('/dashboard/produk')
    expect(listHref('/dashboard/produk', { q: '', category: 'Minuman' })).toBe(
      '/dashboard/produk?category=Minuman'
    )
    expect(listHref('/dashboard/produk', { q: 'kopi susu' }, 2)).toBe(
      '/dashboard/produk?q=kopi+susu&page=2'
    )
    expect(listHref('/dashboard/inventory', { q: '' }, 4)).toBe(
      '/dashboard/inventory?page=4'
    )
  })
})
