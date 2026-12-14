import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { createServiceClient } from '@/utils/supabase/service'
import { requireStoreOwnership } from '@/lib/dal'
import {
  PRO_PRICE_IDR,
  PRO_ANNUAL_PRICE_IDR,
  ON_TABLE_ADDON_PRICE_IDR,
  INVENTORY_ADDON_PRICE_IDR,
  PRO_BUNDLE_MONTHLY_PRICE_IDR,
  PRO_BUNDLE_ANNUAL_PRICE_IDR,
  isPro,
} from '@/lib/plan'
import { createXenditInvoice } from '@/lib/xendit'
import { checkRateLimit, tooManyRequests, clientIp } from '@/lib/rateLimit'
import { resolveBaseUrl } from '@/lib/site'

export async function POST(req) {
  try {
    const { storeId, planType = 'monthly', addOn } = await req.json()

    const { store, user, error: ownErr } = await requireStoreOwnership(storeId)
    if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403 })

    const rate = await checkRateLimit(`payment:create:${user.id}`, { limit: 10, windowSeconds: 300 })
    if (!rate.allowed) return tooManyRequests(rate.retryAfter)

    const isBundleAnnual =
      planType === 'bundle_annual' ||
      planType === 'bundle-annual' ||
      planType === 'bundling_annual'
    const isBundle =
      isBundleAnnual ||
      planType === 'bundle' ||
      planType === 'bundling' ||
      planType === 'pro_bundle' ||
      addOn === 'bundle'
    const isAnnual = planType === 'annual' || isBundleAnnual
    const isOnTableAddon =
      planType === 'on_table_addon' ||
      planType === 'on_table' ||
      planType === 'addon' ||
      planType === 'add_on' ||
      planType === 'on-table' ||
      addOn === 'on_table' ||
      addOn === 'addon' ||
      addOn === true

    const isInventoryAddon =
      planType === 'inventory_addon' ||
      planType === 'inventory' ||
      planType === 'inventory_gudang' ||
      planType === 'add_on_inventory' ||
      addOn === 'inventory'

    // Add-on (On the Table / Inventory) hanya untuk toko PRO aktif. Tanpa ini
    // toko FREE bisa membayar add-on yang tidak bisa dipakai.
    if ((isOnTableAddon || isInventoryAddon) && !isPro(store)) {
      const addonName = isInventoryAddon ? 'Inventory Gudang' : 'On the Table'
      return NextResponse.json(
        { error: `Add-on ${addonName} membutuhkan langganan PRO aktif. Aktifkan PRO dulu, lalu beli add-on.` },
        { status: 403 }
      )
    }
    const grossAmount = isOnTableAddon
      ? ON_TABLE_ADDON_PRICE_IDR
      : isInventoryAddon
      ? INVENTORY_ADDON_PRICE_IDR
      : isBundle
      ? isBundleAnnual
        ? PRO_BUNDLE_ANNUAL_PRICE_IDR
        : PRO_BUNDLE_MONTHLY_PRICE_IDR
      : isAnnual
      ? PRO_ANNUAL_PRICE_IDR
      : PRO_PRICE_IDR
    const planDurationDays = isAnnual ? 365 : 30
    const planValue = isOnTableAddon
      ? 'ON_TABLE_ADDON'
      : isInventoryAddon
      ? 'INVENTORY_ADDON'
      : isBundle
      ? isBundleAnnual
        ? 'PRO_BUNDLE_ANNUAL'
        : 'PRO_BUNDLE'
      : isAnnual
      ? 'PRO_ANNUAL'
      : 'PRO'
    const planItemName = isOnTableAddon
      ? 'Yandihan Kasir - Add-on On the Table'
      : isInventoryAddon
      ? 'Yandihan Kasir - Add-on Inventory Gudang'
      : isBundle
      ? isBundleAnnual
        ? 'Yandihan Kasir - Bundling 1 tahun (PRO + 2 add-on)'
        : 'Yandihan Kasir - Bundling 1 bulan (PRO + 2 add-on)'
      : isAnnual
      ? 'Yandihan Kasir PRO - 1 tahun (Tahunan)'
      : 'Yandihan Kasir PRO - 1 bulan'
    const planItemId = isOnTableAddon
      ? 'ON-TABLE'
      : isInventoryAddon
      ? 'INVENTORY'
      : isBundle
      ? isBundleAnnual
        ? 'BUNDLE-1Y'
        : 'BUNDLE-1M'
      : isAnnual
      ? 'PRO-1Y'
      : 'PRO-1M'

    // order_id dengan prefix PRO- + UUID tanpa dash
    const orderId = `PRO-${randomUUID().replace(/-/g, '')}`

    const service = createServiceClient()

    // Catat order SEBELUM memanggil Xendit
    const { error: orderErr } = await service.from('subscription_orders').insert({
      order_id: orderId,
      store_id: store.id,
      user_id: user.id,
      amount: grossAmount,
      plan: planValue,
      status: 'pending',
    })

    if (orderErr) {
      return NextResponse.json({ error: 'Gagal membuat order. Coba lagi.' }, { status: 500 })
    }

    // Buat invoice Xendit
    const baseUrl = resolveBaseUrl(req)
    let xenditRes
    try {
      xenditRes = await createXenditInvoice({
        externalId: orderId,
        amount: grossAmount,
        description: planItemName,
        customerEmail: user.email,
        customerName: store.name,
        items: [
          {
            name: planItemName,
            quantity: 1,
            price: grossAmount,
            category: 'Software',
          },
        ],
        successRedirectUrl: `${baseUrl}/dashboard/billing?payment=success`,
        failureRedirectUrl: `${baseUrl}/dashboard/billing?payment=failed`,
      })
    } catch (error) {
      console.error('Gagal menghubungi Xendit', {
        orderId,
        message: error?.message,
      })
      await service
        .from('subscription_orders')
        .update({ status: 'gateway_error', updated_at: new Date().toISOString() })
        .eq('order_id', orderId)
      return NextResponse.json(
        { error: 'Gagal menghubungi gateway pembayaran. Coba lagi.' },
        { status: 502 }
      )
    }

    // Jangan sampai respons HTML/teks dari proxy membuat route melempar error
    // dan meninggalkan order berstatus pending selamanya.
    const xenditData = await xenditRes.json().catch(() => null)

    // Xendit mengembalikan `error_code` (bukan `code`). Dulu field yang dibaca
    // salah, sehingga penyebab kegagalan tidak pernah muncul di log/UI.
    const xenditErrorCode = xenditData?.error_code || xenditData?.code
    const xenditErrorMessage = xenditData?.message

    if (!xenditRes.ok || !xenditData?.id) {
      // Update order status ke gateway_error beserta code Xendit
      await service
        .from('subscription_orders')
        .update({ status: 'gateway_error', updated_at: new Date().toISOString() })
        .eq('order_id', orderId)

      console.error('Xendit Invoice error', {
        orderId,
        status: xenditRes.status,
        code: xenditErrorCode,
        message: xenditErrorMessage,
      })

      const userMessage = xenditErrorCode
        ? `Gagal membuat invoice (${xenditErrorCode}). ${
            xenditErrorMessage || 'Hubungi pengelola jika masalah berlanjut.'
          }`
        : 'Gagal menghubungi gateway pembayaran. Coba lagi.'

      return NextResponse.json({ error: userMessage }, { status: 502 })
    }

    // Simpan invoice_id Xendit ke order untuk referensi
    await service
      .from('subscription_orders')
      .update({ xendit_invoice_id: xenditData.id, updated_at: new Date().toISOString() })
      .eq('order_id', orderId)

    return NextResponse.json({
      invoiceUrl: xenditData.invoice_url,
      invoiceId: xenditData.id,
      orderId,
    })
  } catch (error) {
    console.error('Payment create error', { ip: clientIp(req), message: error?.message })
    return NextResponse.json({ error: 'Terjadi kesalahan. Coba lagi.' }, { status: 500 })
  }
}