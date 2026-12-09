import { describe, expect, it } from 'vitest'
import {
  isPro,
  planTier,
  maxCashiers,
  hasOnTableFeature,
  nextOnTableUntil,
  PRO_MONTHLY_PRICE_IDR,
  PRO_ON_TABLE_MONTHLY_PRICE_IDR,
  PLAN_LIMITS,
  ON_TABLE_ADDON_DAYS,
} from '@/lib/plan'

const FREE_STORE = { subscription_tier: 'FREE', subscription_end_date: null }
const PRO_ACTIVE_STORE = {
  subscription_tier: 'PRO',
  subscription_end_date: '2026-12-31T17:00:00.000Z',
}
const PRO_EXPIRED_STORE = {
  subscription_tier: 'PRO',
  subscription_end_date: '2020-01-01T00:00:00.000Z',
}
const PRO_NO_END_DATE = { subscription_tier: 'PRO', subscription_end_date: null }
const NULL_STORE = null

describe('plan helpers', () => {
  describe('isPro', () => {
    it('FREE bukan PRO', () => {
      expect(isPro(FREE_STORE)).toBe(false)
    })

    it('PRO aktif adalah PRO', () => {
      expect(isPro(PRO_ACTIVE_STORE)).toBe(true)
    })

    it('PRO kedaluwarsa bukan PRO', () => {
      expect(isPro(PRO_EXPIRED_STORE)).toBe(false)
    })

    it('PRO tanpa end_date dianggap aktif (grandfather)', () => {
      expect(isPro(PRO_NO_END_DATE)).toBe(true)
    })

    it('null bukan PRO', () => {
      expect(isPro(NULL_STORE)).toBe(false)
    })
  })

  describe('planTier', () => {
    it('mengembalikan FREE untuk non-PRO', () => {
      expect(planTier(FREE_STORE)).toBe('FREE')
      expect(planTier(NULL_STORE)).toBe('FREE')
    })

    it('mengembalikan PRO untuk PRO aktif', () => {
      expect(planTier(PRO_ACTIVE_STORE)).toBe('PRO')
    })
  })

  describe('maxCashiers', () => {
    it('FREE dibatasi 1 kasir', () => {
      expect(maxCashiers(FREE_STORE)).toBe(PLAN_LIMITS.FREE.maxCashiers)
    })

    it('PRO tidak terbatas', () => {
      expect(maxCashiers(PRO_ACTIVE_STORE)).toBe(Infinity)
    })
  })

  describe('harga', () => {
    it('PRO bulanan Rp 78.000', () => {
      expect(PRO_MONTHLY_PRICE_IDR).toBe(78000)
    })

    it('PRO + On the Table = Rp 128.000', () => {
      expect(PRO_ON_TABLE_MONTHLY_PRICE_IDR).toBe(128000)
    })
  })

  describe('hasOnTableFeature', () => {
    it('false untuk toko kosong', () => {
      expect(hasOnTableFeature(null)).toBe(false)
      expect(hasOnTableFeature({})).toBe(false)
    })

    it('aktif tanpa tanggal dianggap grandfathered', () => {
      expect(hasOnTableFeature({ subscription_tier: 'PRO', on_table_enabled: true, on_table_until: null })).toBe(true)
    })

    it('aktif kalau masa aktif masih tersisa', () => {
      expect(hasOnTableFeature({
        subscription_tier: 'PRO',
        on_table_enabled: true,
        on_table_until: new Date(Date.now() + 60_000).toISOString(),
      })).toBe(true)
    })

    it('non-PRO tidak bisa memakai On the Table walau add-on aktif', () => {
      expect(hasOnTableFeature({
        subscription_tier: 'FREE',
        on_table_enabled: true,
        on_table_until: new Date(Date.now() + 60_000).toISOString(),
      })).toBe(false)
    })

    it('mati kalau masa aktif sudah lewat', () => {
      expect(hasOnTableFeature({
        on_table_enabled: true,
        on_table_until: new Date(Date.now() - 60_000).toISOString(),
      })).toBe(false)
    })

    it('tanggal tidak valid tidak mengunci toko', () => {
      expect(hasOnTableFeature({
        subscription_tier: 'PRO',
        on_table_enabled: true,
        on_table_until: 'bukan-tanggal',
      })).toBe(true)
    })
  })

  describe('nextOnTableUntil', () => {
    const now = Date.UTC(2026, 0, 1)
    const day = 24 * 60 * 60 * 1000

    it('menambah 30 hari dari sekarang kalau belum punya masa aktif', () => {
      expect(nextOnTableUntil(null, now)).toBe(
        new Date(now + ON_TABLE_ADDON_DAYS * day).toISOString()
      )
    })

    it('memperpanjang dari sisa masa aktif, bukan dari sekarang', () => {
      const future = now + 10 * day
      expect(nextOnTableUntil(new Date(future).toISOString(), now)).toBe(
        new Date(future + ON_TABLE_ADDON_DAYS * day).toISOString()
      )
    })

    it('masa aktif yang sudah lewat dihitung dari sekarang', () => {
      expect(nextOnTableUntil(new Date(now - 10 * day).toISOString(), now)).toBe(
        new Date(now + ON_TABLE_ADDON_DAYS * day).toISOString()
      )
    })
  })
})
