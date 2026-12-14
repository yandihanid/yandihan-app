import { beforeEach, describe, expect, it, vi } from 'vitest'

const { isXenditPaidStatus } = vi.hoisted(() => ({
  isXenditPaidStatus: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/utils/supabase/service', () => ({ createServiceClient: vi.fn() }))
vi.mock('@/lib/xendit', () => ({
  getXenditInvoice: vi.fn(),
  isXenditPaidStatus,
}))

import { applyPaidInvoice, isBundleOrder } from '@/lib/subscriptionOrders'

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0)
const DAY = 24 * 60 * 60 * 1000

function makeQuery({ maybeSingle, updateError = null } = {}) {
  const query = {}
  query.updatePayloads = []
  query.select = vi.fn(() => query)
  query.update = vi.fn((payload) => {
    query.updatePayloads.push(payload)
    return query
  })
  query.eq = vi.fn(() => query)
  query.is = vi.fn(() => query)
  query.maybeSingle = vi.fn(() =>
    Promise.resolve(maybeSingle ?? { data: null, error: null })
  )
  query.then = (resolve, reject) =>
    Promise.resolve({ data: null, error: updateError }).then(resolve, reject)
  return query
}

function makeService({ orderQuery, storeQuery, rpc = vi.fn() }) {
  return {
    from: vi.fn((table) =>
      table === 'subscription_orders' ? orderQuery : storeQuery
    ),
    rpc,
  }
}

const order = {
  order_id: 'order-addon-1',
  store_id: 'store-1',
  amount: 50000,
  plan: 'ON_TABLE_ADDON',
  consumed_at: null,
}

const invoice = {
  id: 'invoice-1',
  external_id: 'order-addon-1',
  amount: 50000,
  status: 'PAID',
}

describe('applyPaidInvoice untuk add-on On the Table', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    isXenditPaidStatus.mockReturnValue(true)
  })

  it('mengisi masa aktif 30 hari saat add-on baru lunas', async () => {
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: order.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: { on_table_enabled: false, on_table_until: null },
        error: null,
      },
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery }),
      order,
      invoice
    )

    expect(result.applied).toBe(true)
    expect(result.expiresAt).toBe(new Date(NOW + 30 * DAY).toISOString())
    expect(orderQuery.is).toHaveBeenCalledWith('consumed_at', null)
    expect(storeQuery.updatePayloads[0]).toEqual(
      expect.objectContaining({
        on_table_enabled: true,
        on_table_until: new Date(NOW + 30 * DAY).toISOString(),
      })
    )
  })

  it('memperpanjang dari sisa masa aktif, bukan dari sekarang', async () => {
    const remaining = NOW + 10 * DAY
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: order.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: {
          on_table_enabled: true,
          on_table_until: new Date(remaining).toISOString(),
        },
        error: null,
      },
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery }),
      order,
      invoice
    )

    expect(result.expiresAt).toBe(new Date(remaining + 30 * DAY).toISOString())
  })

  it('tidak memperpanjang dua kali kalau proses lain sudah menang', async () => {
    const orderQuery = makeQuery({
      maybeSingle: { data: null, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: { on_table_enabled: false, on_table_until: null },
        error: null,
      },
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery }),
      order,
      invoice
    )

    expect(result).toEqual({ applied: false, reason: 'already_consumed' })
    expect(storeQuery.update).not.toHaveBeenCalled()
  })

  it('mengembalikan order ke pending kalau aktivasi toko gagal', async () => {
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: order.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: { on_table_enabled: false, on_table_until: null },
        error: null,
      },
      updateError: { code: 'XX000', message: 'database down' },
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery }),
      order,
      invoice
    )

    expect(result).toEqual({ applied: false, reason: 'db_error' })
    expect(orderQuery.updatePayloads.at(-1)).toEqual(
      expect.objectContaining({ status: 'pending', consumed_at: null })
    )
  })
})

describe('applyPaidInvoice untuk add-on Inventory Gudang', () => {
  const inventoryOrder = {
    order_id: 'order-inventory-1',
    store_id: 'store-1',
    amount: 69000,
    plan: 'INVENTORY_ADDON',
    consumed_at: null,
  }
  const inventoryInvoice = {
    id: 'invoice-inventory-1',
    external_id: 'order-inventory-1',
    amount: 69000,
    status: 'PAID',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    isXenditPaidStatus.mockReturnValue(true)
  })

  it('mengisi inventory_enabled dan masa aktif 30 hari saat lunas', async () => {
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: inventoryOrder.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: { inventory_enabled: false, inventory_until: null },
        error: null,
      },
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery }),
      inventoryOrder,
      inventoryInvoice
    )

    expect(result.applied).toBe(true)
    expect(result.addonType).toBe('inventory')
    expect(result.expiresAt).toBe(new Date(NOW + 30 * DAY).toISOString())
    expect(storeQuery.updatePayloads[0]).toEqual(
      expect.objectContaining({
        inventory_enabled: true,
        inventory_until: new Date(NOW + 30 * DAY).toISOString(),
      })
    )
  })

  it('memperpanjang inventory_until dari sisa masa aktif', async () => {
    const remaining = NOW + 10 * DAY
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: inventoryOrder.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: {
          inventory_enabled: true,
          inventory_until: new Date(remaining).toISOString(),
        },
        error: null,
      },
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery }),
      inventoryOrder,
      inventoryInvoice
    )

    expect(result.applied).toBe(true)
    expect(result.expiresAt).toBe(new Date(remaining + 30 * DAY).toISOString())
  })
})

describe('applyPaidInvoice untuk paket bundling', () => {
  const bundleOrder = {
    order_id: 'order-bundle-1',
    store_id: 'store-1',
    amount: 179000,
    plan: 'PRO_BUNDLE',
    consumed_at: null,
  }
  const bundleInvoice = {
    id: 'invoice-bundle-1',
    external_id: 'order-bundle-1',
    amount: 179000,
    status: 'PAID',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    isXenditPaidStatus.mockReturnValue(true)
  })

  it('mendeteksi plan bundling bulanan dan tahunan', () => {
    expect(isBundleOrder({ plan: 'PRO_BUNDLE' })).toBe(true)
    expect(isBundleOrder({ plan: 'PRO_BUNDLE_ANNUAL' })).toBe(true)
    expect(isBundleOrder({ plan: 'PRO' })).toBe(false)
    expect(isBundleOrder({ plan: 'INVENTORY_ADDON' })).toBe(false)
  })

  it('memperpanjang PRO dan mengaktifkan kedua add-on sampai tanggal berakhir', async () => {
    const newEnd = new Date(NOW + 30 * DAY).toISOString()
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: bundleOrder.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: { on_table_until: null, inventory_until: null },
        error: null,
      },
    })
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          applied: true,
          reason: 'applied',
          store_id: 'store-1',
          subscription_end_date: newEnd,
        },
      ],
      error: null,
    })

    const result = await applyPaidInvoice(
      makeService({ orderQuery, storeQuery, rpc }),
      bundleOrder,
      bundleInvoice
    )

    expect(result.applied).toBe(true)
    expect(result.bundle).toBe(true)
    expect(rpc).toHaveBeenCalledWith(
      'consume_subscription_order',
      expect.objectContaining({ p_days: 30 })
    )
    expect(storeQuery.updatePayloads[0]).toEqual(
      expect.objectContaining({
        trial_ends_at: null,
        on_table_enabled: true,
        inventory_enabled: true,
        on_table_until: newEnd,
        inventory_until: newEnd,
      })
    )
  })

  it('tidak memundurkan add-on yang masa aktifnya lebih panjang', async () => {
    const newEnd = new Date(NOW + 30 * DAY).toISOString()
    const later = new Date(NOW + 60 * DAY).toISOString()
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: bundleOrder.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: {
        data: { on_table_until: later, inventory_until: later },
        error: null,
      },
    })
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          applied: true,
          reason: 'applied',
          store_id: 'store-1',
          subscription_end_date: newEnd,
        },
      ],
      error: null,
    })

    await applyPaidInvoice(
      makeService({ orderQuery, storeQuery, rpc }),
      bundleOrder,
      bundleInvoice
    )

    expect(storeQuery.updatePayloads[0]).toEqual(
      expect.objectContaining({
        on_table_until: later,
        inventory_until: later,
      })
    )
  })

  it('bundling tahunan memakai 365 hari', async () => {
    const annualOrder = { ...bundleOrder, plan: 'PRO_BUNDLE_ANNUAL', amount: 1790000 }
    const annualInvoice = { ...bundleInvoice, amount: 1790000 }
    const newEnd = new Date(NOW + 365 * DAY).toISOString()
    const orderQuery = makeQuery({
      maybeSingle: { data: { order_id: annualOrder.order_id }, error: null },
    })
    const storeQuery = makeQuery({
      maybeSingle: { data: { on_table_until: null, inventory_until: null }, error: null },
    })
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          applied: true,
          reason: 'applied',
          store_id: 'store-1',
          subscription_end_date: newEnd,
        },
      ],
      error: null,
    })

    await applyPaidInvoice(
      makeService({ orderQuery, storeQuery, rpc }),
      annualOrder,
      annualInvoice
    )

    expect(rpc).toHaveBeenCalledWith(
      'consume_subscription_order',
      expect.objectContaining({ p_days: 365 })
    )
  })
})
