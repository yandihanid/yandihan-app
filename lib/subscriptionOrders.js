import 'server-only'
import { createServiceClient } from '@/utils/supabase/service'
import { getXenditInvoice, isXenditPaidStatus } from '@/lib/xendit'
import {
  nextInventoryUntil,
  nextOnTableUntil,
  PRO_BUNDLE_ANNUAL_DAYS,
  PRO_BUNDLE_DAYS,
} from '@/lib/plan'
import { auditLog } from '@/lib/audit'

/**
 * Order langganan yang masih 'pending' setelah batas ini dianggap gagal.
 *
 * Sistem kini menggunakan Xendit untuk semua transaksi pembayaran.
 * Link pembayaran yang ditinggalkan tetap terlihat "menunggu" di riwayat.
 * Batas 60 menit membuat daftar tidak menggantung dan mencegah order lama
 * dipakai lagi tanpa sengaja.
 */
export const PENDING_ORDER_TTL_MINUTES = 60

/**
 * Seberapa jauh ke belakang rekonsiliasi mencari order pending.
 *
 * Sengaja lebih panjang dari TTL di atas: kalau webhook tidak datang, order
 * yang sudah dibayar tetap harus bisa diselamatkan walau umurnya sudah lewat
 * satu jam. Invoice Xendit sendiri berlaku 24 jam.
 */
const RECONCILE_LOOKBACK_HOURS = 24

/**
 * Tandai order pending yang sudah lewat masa berlaku sebagai 'gagal'.
 *
 * Dipanggil saat halaman billing dibuka dan sebelum order baru dibuat. Aman
 * dipanggil berulang: fungsi database hanya menyentuh baris yang masih
 * 'pending' dan lebih tua dari batas.
 */
export async function expireStaleSubscriptionOrders() {
  try {
    const supabase = createServiceClient()
    const { data, error } = await supabase.rpc('expire_stale_subscription_orders', {
      p_minutes: PENDING_ORDER_TTL_MINUTES,
    })

    if (error) {
      // Jangan gagalkan halaman billing hanya karena pembersihan gagal. Order
      // pending tetap tampil, hanya belum berubah status.
      console.error('Gagal menandai order pending sebagai gagal', {
        code: error.code,
        message: error.message,
      })
      return 0
    }

    return Number(data ?? 0)
  } catch (error) {
    console.error('expireStaleSubscriptionOrders gagal', { message: error?.message })
    return 0
  }
}

/**
 * Jenis add-on dari sebuah order, bukan perpanjangan langganan.
 *
 * `plan` diisi oleh app/api/payment/route.js ('ON_TABLE_ADDON' /
 * 'INVENTORY_ADDON'), jadi penentuannya cukup dari situ. Sebelumnya callback
 * juga menebak lewat nominal -- tebakan yang bisa salah kalau suatu saat ada
 * harga lain di angka itu. Plan 'ADDON' lama tetap dianggap On the Table.
 */
export function addonKind(order) {
  const plan = String(order?.plan || '').toLowerCase()
  if (!plan) return null
  if (/inventory/.test(plan)) return 'inventory'
  if (/on.?table|addon/.test(plan)) return 'on_table'
  return null
}

export function isAddonOrder(order) {
  return addonKind(order) !== null
}

/**
 * Bundling = PRO + On the Table + Inventory dalam satu pembayaran.
 *
 * Plan-nya diawali 'PRO_BUNDLE' (bulanan/tahunan). Order ini diperlakukan
 * sebagai perpanjangan langganan, lalu kedua add-on ikut diisi sampai tanggal
 * akhir langganan yang baru.
 */
export function isBundleOrder(order) {
  return /^PRO_BUNDLE/.test(String(order?.plan || '').toUpperCase())
}

/** Kolom `stores` dan fungsi perpanjangan untuk tiap jenis add-on. */
const ADDON_CONFIG = {
  on_table: {
    label: 'On the Table',
    enabledColumn: 'on_table_enabled',
    untilColumn: 'on_table_until',
    nextUntil: nextOnTableUntil,
    auditAction: 'activate_on_table_addon',
  },
  inventory: {
    label: 'Inventory Gudang',
    enabledColumn: 'inventory_enabled',
    untilColumn: 'inventory_until',
    nextUntil: nextInventoryUntil,
    auditAction: 'activate_inventory_addon',
  },
}

/**
 * Database yang belum menjalankan migrasi add-on belum punya kolom
 * `*_until`. Add-on harus tetap bisa diaktifkan (tanpa masa aktif) supaya
 * pembayaran yang sudah masuk tidak tertahan hanya karena satu migrasi belum
 * dijalankan.
 */
function isMissingUntilColumn(error, column) {
  const message = String(error?.message || '')
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    new RegExp(column, 'i').test(message)
  )
}

/**
 * Tanggal akhir add-on saat bundling: jangan pernah memundurkan masa aktif yang
 * sudah dibeli terpisah. Ambil yang paling akhir antara tanggal bawaan
 * langganan baru dan sisa add-on yang sudah ada.
 */
function latestIso(value, fallbackMs) {
  const ms = value ? new Date(value).getTime() : NaN
  return new Date(Number.isFinite(ms) && ms > fallbackMs ? ms : fallbackMs).toISOString()
}

/**
 * Terapkan invoice Xendit yang sudah lunas ke database. Satu implementasi untuk
 * tiga jalur yang bisa tiba bersamaan: webhook, tombol "Cek Status", dan
 * rekonsiliasi saat halaman billing dibuka.
 *
 * Idempoten: perpanjangan lewat RPC yang mengunci baris order, add-on ditandai
 * `consumed_at` sehingga pemanggilan kedua tidak mengubah apa pun.
 */
export async function applyPaidInvoice(service, order, invoice) {
  if (!order || !invoice) return { applied: false, reason: 'not_found' }
  if (!isXenditPaidStatus(invoice)) return { applied: false, reason: 'unpaid' }

  // Sudah pernah diproses: jangan aktifkan dua kali.
  if (order.consumed_at) return { applied: false, reason: 'already_consumed' }

  if (invoice.external_id && invoice.external_id !== order.order_id) {
    return { applied: false, reason: 'external_id_mismatch' }
  }

  if (Number(invoice.amount) !== Number(order.amount)) {
    return { applied: false, reason: 'amount_mismatch' }
  }

  const now = new Date().toISOString()
  const invoiceId = invoice.id ?? order.xendit_invoice_id ?? null

  const kind = addonKind(order)
  if (kind) {
    const config = ADDON_CONFIG[kind]

    // Add-on tidak mengubah masa langganan; cukup tandai lunas dan aktifkan fitur.
    //
    // `is('consumed_at', null)` membuat penandaan ini atomik. Tanpa syarat itu,
    // webhook dan tombol "Cek Status" yang tiba bersamaan sama-sama lolos
    // pemeriksaan awal dan sama-sama memperpanjang masa aktif 30 hari.
    const { data: marked, error: orderErr } = await service
      .from('subscription_orders')
      .update({
        status: 'paid',
        consumed_at: now,
        xendit_invoice_id: invoiceId,
        updated_at: now,
      })
      .eq('order_id', order.order_id)
      .is('consumed_at', null)
      .select('order_id')
      .maybeSingle()

    if (orderErr) {
      console.error(`Gagal menandai order add-on ${config.label} lunas`, {
        orderId: order.order_id,
        code: orderErr.code,
        message: orderErr.message,
      })
      return { applied: false, reason: 'db_error' }
    }

    if (!marked) {
      // Proses lain sudah menang balapan; jangan aktifkan/perpanjang dua kali.
      return { applied: false, reason: 'already_consumed' }
    }

    // Baca dulu masa aktif yang tersisa. Kalau database belum punya kolom
    // `*_until` (migrasi add-on belum dijalankan), fallback ke bentuk lama.
    let storeState = null
    const primaryRead = await service
      .from('stores')
      .select(`${config.enabledColumn}, ${config.untilColumn}`)
      .eq('id', order.store_id)
      .maybeSingle()

    if (primaryRead.error) {
      const fallbackRead = await service
        .from('stores')
        .select(config.enabledColumn)
        .eq('id', order.store_id)
        .maybeSingle()
      if (!fallbackRead.error) storeState = fallbackRead.data
    } else {
      storeState = primaryRead.data
    }

    // Toko lama yang sudah aktif tanpa tanggal tetap grandfathered. Toko baru
    // atau perpanjangan mendapat 30 hari dari sisa masa aktif yang paling akhir.
    const grandfathered =
      storeState?.[config.enabledColumn] === true && !storeState?.[config.untilColumn]
    const storeUpdate = { [config.enabledColumn]: true, updated_at: now }
    if (!grandfathered) {
      storeUpdate[config.untilColumn] = config.nextUntil(storeState?.[config.untilColumn])
    }

    let { error: storeErr } = await service
      .from('stores')
      .update(storeUpdate)
      .eq('id', order.store_id)

    let activatedUntil = storeUpdate[config.untilColumn] ?? null

    if (storeErr && isMissingUntilColumn(storeErr, config.untilColumn)) {
      const retry = await service
        .from('stores')
        .update({ [config.enabledColumn]: true, updated_at: now })
        .eq('id', order.store_id)
      storeErr = retry.error
      activatedUntil = null
    }

    if (storeErr) {
      // Ini yang membuat pelanggan "sudah bayar tapi fitur tidak aktif".
      // Kembalikan order ke pending supaya callback/rekonsiliasi berikutnya
      // masih bisa mencoba lagi; tanpa ini order sudah consumed dan tidak
      // pernah diaktifkan.
      console.error(`Gagal mengaktifkan ${config.enabledColumn}`, {
        storeId: order.store_id,
        code: storeErr.code,
        message: storeErr.message,
      })

      const { error: rollbackErr } = await service
        .from('subscription_orders')
        .update({ status: 'pending', consumed_at: null, updated_at: now })
        .eq('order_id', order.order_id)

      if (rollbackErr) {
        console.error('Gagal mengembalikan order add-on ke pending', {
          orderId: order.order_id,
          code: rollbackErr.code,
          message: rollbackErr.message,
        })
      }

      return { applied: false, reason: 'db_error' }
    }

    await auditLog({
      storeId: order.store_id,
      userId: order.user_id ?? null,
      action: config.auditAction,
      targetType: 'subscription',
      targetId: order.order_id,
      details: {
        plan: order.plan,
        addon: kind,
        amount: Number(order.amount),
        expiresAt: activatedUntil,
      },
    })

    return { applied: true, addon: true, addonType: kind, expiresAt: activatedUntil }
  }

  const bundle = isBundleOrder(order)
  const { data, error } = await service.rpc('consume_subscription_order', {
    p_order_id: order.order_id,
    p_gross_amount: Number(invoice.amount),
    p_xendit_invoice_id: invoiceId,
    p_payload: invoice,
    p_days: bundle
      ? order.plan === 'PRO_BUNDLE_ANNUAL'
        ? PRO_BUNDLE_ANNUAL_DAYS
        : PRO_BUNDLE_DAYS
      : order.plan === 'PRO_ANNUAL'
      ? 365
      : 30,
  })

  if (error) {
    console.error('consume_subscription_order gagal', {
      orderId: order.order_id,
      code: error.code,
      message: error.message,
    })
    return { applied: false, reason: 'rpc_error' }
  }

  const result = Array.isArray(data) ? data[0] : data

  if (result?.applied) {
    // Uji coba berubah menjadi langganan berbayar: hapus penanda trial supaya
    // UI tidak lagi menampilkan hitung mundur. Kegagalan update ini tidak
    // menggagalkan aktivasi — hanya label yang tersisa.
    const storeUpdate = { trial_ends_at: null }

    if (bundle && result?.subscription_end_date) {
      const endMs = Math.max(
        Date.now(),
        new Date(result.subscription_end_date).getTime()
      )

      // Baca sisa add-on yang mungkin sudah dibeli terpisah supaya bundling
      // tidak pernah memundurkan masa aktifnya.
      const { data: currentAddons } = await service
        .from('stores')
        .select('on_table_until, inventory_until')
        .eq('id', order.store_id)
        .maybeSingle()

      storeUpdate.on_table_enabled = true
      storeUpdate.on_table_until = latestIso(currentAddons?.on_table_until, endMs)
      storeUpdate.inventory_enabled = true
      storeUpdate.inventory_until = latestIso(currentAddons?.inventory_until, endMs)
      storeUpdate.updated_at = now
    }

    const { error: storeErr } = await service
      .from('stores')
      .update(storeUpdate)
      .eq('id', order.store_id)

    if (storeErr) {
      console.error('Gagal memperbarui toko setelah pembayaran', {
        storeId: order.store_id,
        bundle,
        code: storeErr.code,
        message: storeErr.message,
      })
    }

    await auditLog({
      storeId: order.store_id,
      userId: order.user_id ?? null,
      action: bundle ? 'activate_bundle' : 'activate_subscription',
      targetType: 'subscription',
      targetId: order.order_id,
      details: {
        plan: order.plan,
        amount: Number(order.amount),
        expiresAt: result?.subscription_end_date ?? null,
        ...(bundle ? { addons: ['on_table', 'inventory'] } : {}),
      },
    })
  }

  return {
    applied: Boolean(result?.applied),
    reason: result?.reason ?? null,
    expiresAt: result?.subscription_end_date ?? null,
    ...(bundle ? { bundle: true } : {}),
  }
}

/**
 * Periksa sendiri order yang masih pending ke Xendit, lalu terapkan yang sudah
 * lunas. Dipanggil saat halaman billing dibuka.
 *
 * Webhook tetap jalur utama, tapi di mode test -- atau kalau URL webhook salah
 * pasang -- notifikasi bisa tidak pernah datang. Tanpa ini, pembeli yang sudah
 * membayar hanya melihat tombol "beli" lagi.
 */
export async function reconcilePendingOrders(storeId, { limit = 3 } = {}) {
  if (!storeId) return 0

  try {
    const service = createServiceClient()
    const since = new Date(
      Date.now() - RECONCILE_LOOKBACK_HOURS * 60 * 60 * 1000
    ).toISOString()

    const { data: orders, error } = await service
      .from('subscription_orders')
      .select('order_id, store_id, amount, plan, consumed_at, xendit_invoice_id')
      .eq('store_id', storeId)
      .eq('status', 'pending')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error || !orders?.length) return 0

    const results = await Promise.all(
      orders
        .filter((order) => order.xendit_invoice_id)
        .map(async (order) => {
          const invoice = await getXenditInvoice(order.xendit_invoice_id)
          if (!invoice) return 0

          const result = await applyPaidInvoice(service, order, invoice)
          return result.applied ? 1 : 0
        })
    )

    return results.reduce((total, value) => total + value, 0)
  } catch (error) {
    console.error('reconcilePendingOrders gagal', { message: error?.message })
    return 0
  }
}
