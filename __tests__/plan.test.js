import { describe, expect, it } from 'vitest'
import {
  isPro,
  isTrialActive,
  trialDaysLeft,
  hasTrialEnded,
  trialEndFrom,
  planTier,
  maxCashiers,
  hasOnTableFeature,
  nextOnTableUntil,
  hasInventoryFeature,
  nextInventoryUntil,
  PRO_MONTHLY_PRICE_IDR,
  PRO_ON_TABLE_MONTHLY_PRICE_IDR,
  PRO_BUNDLE_MONTHLY_PRICE_IDR,
  PRO_BUNDLE_ANNUAL_PRICE_IDR,
  PLAN_LIMITS,
  ON_TABLE_ADDON_DAYS,
  INVENTORY_ADDON_DAYS,
  INVENTORY_ADDON_PRICE_IDR,
  TRIAL_DAYS,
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

  describe('uji coba 30 hari', () => {
    // isPro() memakai Date.now() nyata, jadi basis waktunya harus "sekarang",
    // bukan tanggal tetap yang bisa jatuh di masa lalu saat test dijalankan.
    const now = Date.now()
    const day = 24 * 60 * 60 * 1000
    const trialStore = (daysLeft, extra = {}) => ({
      subscription_tier: 'PRO',
      subscription_end_date: new Date(now + daysLeft * day).toISOString(),
      trial_ends_at: new Date(now + daysLeft * day).toISOString(),
      ...extra,
    })

    it('trialEndFrom memberi 30 hari dari sekarang', () => {
      expect(TRIAL_DAYS).toBe(30)
      expect(trialEndFrom(now)).toBe(new Date(now + 30 * day).toISOString())
    })

    it('isTrialActive benar selama masa uji coba dan tier PRO', () => {
      expect(isTrialActive(trialStore(30), now)).toBe(true)
      expect(isTrialActive(trialStore(-1), now)).toBe(false)
      expect(isTrialActive({ subscription_tier: 'FREE', trial_ends_at: new Date(now + day).toISOString() }, now)).toBe(false)
      expect(isTrialActive({ subscription_tier: 'PRO', subscription_end_date: null }, now)).toBe(false)
      expect(isTrialActive(null, now)).toBe(false)
    })

    it('trialDaysLeft membulatkan sisa hari ke atas', () => {
      expect(trialDaysLeft(trialStore(30), now)).toBe(30)
      expect(trialDaysLeft(trialStore(2.2), now)).toBe(3)
      expect(trialDaysLeft(trialStore(0.1), now)).toBe(1)
      expect(trialDaysLeft(trialStore(-2), now)).toBe(0)
    })

    it('hasTrialEnded menandai toko yang uji cobanya sudah lewat', () => {
      expect(hasTrialEnded(trialStore(-1), now)).toBe(true)
      expect(hasTrialEnded(trialStore(1), now)).toBe(false)
      expect(hasTrialEnded({ subscription_tier: 'FREE' }, now)).toBe(false)
    })

    it('selama trial semua fitur PRO aktif, setelah habis kembali dibatasi', () => {
      const active = trialStore(10)
      expect(planTier(active)).toBe('PRO')
      expect(maxCashiers(active)).toBe(Infinity)

      const ended = trialStore(-1)
      expect(planTier(ended)).toBe('FREE')
      expect(maxCashiers(ended)).toBe(PLAN_LIMITS.FREE.maxCashiers)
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
    it('PRO bulanan Rp 99.000', () => {
      expect(PRO_MONTHLY_PRICE_IDR).toBe(99000)
    })

    it('PRO + On the Table = Rp 148.000', () => {
      expect(PRO_ON_TABLE_MONTHLY_PRICE_IDR).toBe(148000)
    })

    it('Bundling bulanan Rp 179.000 dan tahunan Rp 1.790.000', () => {
      expect(PRO_BUNDLE_MONTHLY_PRICE_IDR).toBe(179000)
      expect(PRO_BUNDLE_ANNUAL_PRICE_IDR).toBe(1790000)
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

  describe('hasInventoryFeature', () => {
    it('false untuk toko kosong', () => {
      expect(hasInventoryFeature(null)).toBe(false)
      expect(hasInventoryFeature({})).toBe(false)
    })

    it('aktif tanpa tanggal dianggap grandfathered', () => {
      expect(
        hasInventoryFeature({
          subscription_tier: 'PRO',
          inventory_enabled: true,
          inventory_until: null,
        })
      ).toBe(true)
    })

    it('aktif kalau masa aktif masih tersisa', () => {
      expect(
        hasInventoryFeature({
          subscription_tier: 'PRO',
          inventory_enabled: true,
          inventory_until: new Date(Date.now() + 60_000).toISOString(),
        })
      ).toBe(true)
    })

    it('non-PRO tidak bisa memakai Inventory walau add-on aktif', () => {
      expect(
        hasInventoryFeature({
          subscription_tier: 'FREE',
          inventory_enabled: true,
          inventory_until: new Date(Date.now() + 60_000).toISOString(),
        })
      ).toBe(false)
    })

    it('mati kalau masa aktif sudah lewat', () => {
      expect(
        hasInventoryFeature({
          subscription_tier: 'PRO',
          inventory_enabled: true,
          inventory_until: new Date(Date.now() - 60_000).toISOString(),
        })
      ).toBe(false)
    })

    it('harga add-on Inventory Rp 69.000', () => {
      expect(INVENTORY_ADDON_PRICE_IDR).toBe(69000)
    })
  })

  describe('nextInventoryUntil', () => {
    const now = Date.UTC(2026, 0, 1)
    const day = 24 * 60 * 60 * 1000

    it('menambah 30 hari dari sekarang kalau belum punya masa aktif', () => {
      expect(nextInventoryUntil(null, now)).toBe(
        new Date(now + INVENTORY_ADDON_DAYS * day).toISOString()
      )
    })

    it('memperpanjang dari sisa masa aktif, bukan dari sekarang', () => {
      const future = now + 10 * day
      expect(nextInventoryUntil(new Date(future).toISOString(), now)).toBe(
        new Date(future + INVENTORY_ADDON_DAYS * day).toISOString()
      )
    })

    it('masa aktif yang sudah lewat dihitung dari sekarang', () => {
      expect(nextInventoryUntil(new Date(now - 10 * day).toISOString(), now)).toBe(
        new Date(now + INVENTORY_ADDON_DAYS * day).toISOString()
      )
    })
  })
})
