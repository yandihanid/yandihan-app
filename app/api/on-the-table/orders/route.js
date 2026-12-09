import { NextResponse } from 'next/server'
import { createServiceClient } from '@/utils/supabase/service'
import { createXenditInvoice } from '@/lib/xendit'
import { normalizeItems } from '@/lib/transactionValidation'
import { checkRateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit'
import { resolveBaseUrl } from '@/lib/site'
import { hasOnTableFeature } from '@/lib/plan'
import { normalizePhone } from '@/lib/format'
import { promoDiscountForItems } from '@/lib/promo'
import {
  TABLE_SERVICE_FEE_IDR,
  tableInvoiceExternalId,
} from '@/lib/tableOrderFlow'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NO_STORE = { 'cache-control': 'private, no-store' }

/**
 * Pesanan meja dibuat SEBELUM pembayaran, tetapi belum menjadi transaksi.
 *
 * Stok diperiksa di sini supaya pelanggan tidak diarahkan ke halaman bayar
 * untuk menu yang sudah habis, lalu diperiksa ulang secara atomik oleh
 * submit_transaction() saat pembayaran diterima (satu-satunya penulis stok).
 */
export async function POST(req) {
  // Endpoint ini publik (pelanggan memindai QR), dan setiap permintaan yang
  // lolos membuat baris table_orders sekaligus invoice Xendit. Batasi per IP
  // sebelum pekerjaan lain supaya tidak bisa dipakai mengirim spam pesanan.
  const perIp = await checkRateLimit(`table-order:ip:${clientIp(req)}`, {
    limit: 10,
    windowSeconds: 60,
  })
  if (!perIp.allowed) return tooManyRequests(perIp.retryAfter)

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const { storeId, tableNumber, items: rawItems, promoId: rawPromoId, customerPhone: rawCustomerPhone } =
    body || {}
  const promoId = rawPromoId ? String(rawPromoId).trim() : null
  if (promoId && !UUID_RE.test(promoId)) {
    return NextResponse.json({ error: 'Promo tidak valid.' }, { status: 400, headers: NO_STORE })
  }
  // submit_transaction() selalu mensyaratkan nomor HP untuk promo
  // (promo_usages.phone NOT NULL) — samakan di sini supaya pelanggan tidak
  // membayar dulu lalu gagal dicatat saat settlement.
  const customerPhone = promoId ? normalizePhone(rawCustomerPhone) : null
  if (promoId && !customerPhone) {
    return NextResponse.json(
      { error: 'Nomor HP wajib diisi untuk menggunakan promo.' },
      { status: 400, headers: NO_STORE }
    )
  }
  if (!storeId) {
    return NextResponse.json({ error: 'storeId diperlukan' }, { status: 400, headers: NO_STORE })
  }

  const table = Number.parseInt(tableNumber, 10)
  if (!Number.isFinite(table) || table < 1) {
    return NextResponse.json({ error: 'Nomor meja tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const parsed = normalizeItems(rawItems)
  if (parsed.error) {
    return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE })
  }

  const supabase = createServiceClient()

  // `on_table_until` baru ada setelah migrasi 0028. Kalau database belum
  // menjalankan migrasi itu, fallback ke bentuk lama agar pemesanan meja tidak
  // mati total; masa aktif tidak bisa ditegakkan pada database tersebut.
  let storeRes = await supabase
    .from('stores')
    .select('id, name, on_table_enabled, on_table_until')
    .eq('id', storeId)
    .maybeSingle()

  if (storeRes.error) {
    storeRes = await supabase
      .from('stores')
      .select('id, name, on_table_enabled')
      .eq('id', storeId)
      .maybeSingle()
  }

  const store = storeRes.data
  if (!store) return NextResponse.json({ error: 'Toko tidak ditemukan' }, { status: 404, headers: NO_STORE })
  if (!hasOnTableFeature(store)) {
    return NextResponse.json(
      { error: 'Fitur On the Table belum aktif atau masa aktifnya sudah berakhir.' },
      { status: 403, headers: NO_STORE }
    )
  }

  // Batas per toko melengkapi batas per IP: banyak IP berbeda tetap tidak bisa
  // membanjiri satu toko dengan invoice.
  const perStore = await checkRateLimit(`table-order:store:${store.id}`, {
    limit: 60,
    windowSeconds: 60,
  })
  if (!perStore.allowed) return tooManyRequests(perStore.retryAfter)

  // Kumpulkan seluruh product_id (utama + tambahan) untuk satu kali query.
  const productIds = new Set()
  for (const item of parsed.items) {
    productIds.add(item.product_id)
    for (const sub of item.subs || []) productIds.add(sub.product_id)
  }

  // `stock_mode` hanya ada setelah migrasi 0025. Kalau belum ada, tetap
  // lanjutkan dengan perilaku DIRECT agar pemesanan meja tidak mati.
  let productsRes = await supabase
    .from('products')
    .select('id, name, price, stock, stock_mode, is_sub_product')
    .eq('store_id', storeId)
    .in('id', [...productIds])

  if (productsRes.error) {
    productsRes = await supabase
      .from('products')
      .select('id, name, price, stock, is_sub_product')
      .eq('store_id', storeId)
      .in('id', [...productIds])
  }

  const products = productsRes.data || []

  const productMap = new Map(products.map((p) => [p.id, p]))

  // Hitung kebutuhan stok per produk (termasuk sub-produk) sebelum menyentuh uang.
  const needed = new Map()
  const addNeeded = (productId, qty) => {
    needed.set(productId, (needed.get(productId) || 0) + qty)
  }

  for (const item of parsed.items) {
    const product = productMap.get(item.product_id)
    if (!product) {
      return NextResponse.json(
        { error: 'Ada menu yang sudah tidak tersedia. Muat ulang halaman.' },
        { status: 409, headers: NO_STORE }
      )
    }
    if (product.is_sub_product) {
      return NextResponse.json(
        { error: 'Menu tidak valid. Muat ulang halaman.' },
        { status: 400, headers: NO_STORE }
      )
    }
    addNeeded(item.product_id, item.qty)

    for (const sub of item.subs || []) {
      const subProduct = productMap.get(sub.product_id)
      if (!subProduct) {
        return NextResponse.json(
          { error: 'Ada tambahan menu yang sudah tidak tersedia. Muat ulang halaman.' },
          { status: 409, headers: NO_STORE }
        )
      }
      if (!subProduct.is_sub_product) {
        return NextResponse.json(
          { error: 'Tambahan menu tidak valid. Muat ulang halaman.' },
          { status: 400, headers: NO_STORE }
        )
      }
      addNeeded(sub.product_id, sub.qty)
    }
  }

  for (const [productId, qty] of needed) {
    const product = productMap.get(productId)

    // Produk RECIPE tidak dicek dari products.stock. Ketersediaan bahan baku
    // divalidasi otomatis oleh submit_transaction() saat pembayaran.
    if (product?.stock_mode === 'RECIPE') continue

    const stock = Number(product?.stock ?? 0)
    if (stock < qty) {
      return NextResponse.json(
        {
          error:
            stock <= 0
              ? `"${product.name}" sudah habis.`
              : `Stok "${product.name}" tinggal ${stock}.`,
          productId,
          stock,
        },
        { status: 409, headers: NO_STORE }
      )
    }
  }

  const snapshot = parsed.items.map((item) => {
    const product = productMap.get(item.product_id)
    return {
      product_id: item.product_id,
      name: product.name,
      price: Number(product.price),
      qty: item.qty,
      subs: (item.subs || []).map((sub) => {
        const subProduct = productMap.get(sub.product_id)
        return {
          product_id: sub.product_id,
          name: subProduct.name,
          price: Number(subProduct.price),
          qty: sub.qty,
        }
      }),
    }
  })

  const subtotal = snapshot.reduce((sum, item) => {
    const subsTotal = item.subs.reduce((s, sub) => s + sub.price * sub.qty, 0)
    return sum + item.price * item.qty + subsTotal
  }, 0)

  // Promo (server otoritatif): validasi promo aktif/periode milik toko dan
  // kuota per nomor HP, lalu hitung diskon dari snapshot katalog server
  // (bukan harga dari client). Konsumsi kuota final tetap atomik di
  // submit_transaction() saat settlement; cek di sini hanya pratinjau agar
  // pelanggan tidak membayar untuk promo yang sudah habis kuotanya.
  let promo = null
  let promoDiscount = 0
  if (promoId) {
    const { data: promoRow, error: promoError } = await supabase
      .from('promos')
      .select('id, name, type, value, product_ids, usage_limit_per_phone, starts_at, ends_at, is_active')
      .eq('id', promoId)
      .eq('store_id', storeId)
      .maybeSingle()

    const now = new Date()
    const promoValid =
      !promoError &&
      promoRow &&
      promoRow.is_active !== false &&
      !(promoRow.starts_at && new Date(promoRow.starts_at) > now) &&
      !(promoRow.ends_at && new Date(promoRow.ends_at) < now)

    if (!promoValid) {
      return NextResponse.json(
        { error: 'Promo tidak ditemukan, tidak aktif, atau sudah berakhir.' },
        { status: 400, headers: NO_STORE }
      )
    }

    if (promoRow.usage_limit_per_phone != null) {
      const { data: usage } = await supabase
        .from('promo_usages')
        .select('usage_count')
        .eq('promo_id', promoId)
        .eq('phone', customerPhone)
        .maybeSingle()
      const currentUsage = Number(usage?.usage_count ?? 0)
      if (currentUsage >= Number(promoRow.usage_limit_per_phone)) {
        return NextResponse.json(
          { error: 'Batas penggunaan promo untuk nomor ini sudah tercapai.' },
          { status: 400, headers: NO_STORE }
        )
      }
    }

    promo = promoRow
    promoDiscount = promoDiscountForItems(promo, snapshot, subtotal)
  }

  const serviceFee = TABLE_SERVICE_FEE_IDR
  const amount = subtotal - promoDiscount + serviceFee

  if (amount <= 0) {
    return NextResponse.json({ error: 'Total tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const { data: order, error: orderError } = await supabase
    .from('table_orders')
    .insert({
      store_id: storeId,
      table_number: table,
      items: snapshot,
      subtotal,
      service_fee: serviceFee,
      amount,
      status: 'pending',
      // Kolom promo (migrasi 0032) hanya diisi bila diskon benar-benar
      // terpotong; tanpa diskon, settlement tidak perlu meneruskan promo.
      ...(promoDiscount > 0
        ? { promo_id: promo.id, promo_discount: promoDiscount, customer_phone: customerPhone }
        : {}),
    })
    .select('id')
    .single()

  if (orderError || !order) {
    console.error('Gagal menyimpan pesanan meja', {
      storeId,
      code: orderError?.code,
      message: orderError?.message,
    })
    const missingTable =
      orderError?.code === '42P01' ||
      orderError?.code === 'PGRST205' ||
      /table_orders/.test(orderError?.message || '')
    const missingPromoColumns =
      promoDiscount > 0 &&
      (orderError?.code === '42703' ||
        orderError?.code === 'PGRST204' ||
        /promo_id|promo_discount|customer_phone/.test(orderError?.message || ''))

    return NextResponse.json(
      {
        error: missingPromoColumns
          ? 'Promo belum tersedia di server. Jalankan migrasi 0032 lalu coba lagi.'
          : missingTable
            ? 'Tabel pesanan meja belum terpasang. Jalankan migrasi 0018.'
            : 'Gagal menyimpan pesanan. Coba lagi.',
      },
      { status: 500, headers: NO_STORE }
    )
  }

  const baseUrl = resolveBaseUrl(req)
  const externalId = tableInvoiceExternalId(order.id)

  // Invoice dibuat dengan akun Xendit platform (tanpa sub-account). Uang
  // pelanggan masuk ke saldo platform, lalu dibagikan ke toko lewat
  // pencairan (disbursement) -- lihat lib/storePayout.js.

  // Rincian invoice harus menjumlah ke `amount`. Sub-produk/tambahan punya
  // harga sendiri, jadi ikut ditampilkan; kalau tidak, pelanggan melihat total
  // lebih besar daripada jumlah baris yang tercantum.
  const invoiceItemsWithoutDiscount = []
  for (const item of snapshot) {
    invoiceItemsWithoutDiscount.push({ name: item.name, quantity: item.qty, price: item.price })
    for (const sub of item.subs) {
      invoiceItemsWithoutDiscount.push({
        name: `Tambahan: ${sub.name}`,
        quantity: sub.qty,
        price: sub.price,
      })
    }
  }
  if (serviceFee > 0) {
    invoiceItemsWithoutDiscount.push({ name: 'Biaya layanan pemesanan', quantity: 1, price: serviceFee })
  }
  const invoiceItems = [...invoiceItemsWithoutDiscount]
  if (promoDiscount > 0) {
    // Baris diskon negatif supaya rincian menjumlah ke `amount` setelah
    // promo. Belum terverifikasi Xendit menerima price negatif — bila
    // percobaan pertama ditolak, ulangi sekali tanpa baris ini (nominal
    // yang ditagih tetap `amount`, hanya rincian tampilannya yang kurang).
    invoiceItems.push({ name: `Promo ${promo.name}`, quantity: 1, price: -promoDiscount })
  }

  async function attemptInvoice(itemsToUse) {
    try {
      const res = await createXenditInvoice({
        externalId,
        amount,
        description: `Pesanan Meja ${table} - ${store.name}`,
        customerName: store.name,
        items: itemsToUse,
        successRedirectUrl: `${baseUrl}/t/${storeId}/${table}?payment=success&order=${order.id}`,
        failureRedirectUrl: `${baseUrl}/t/${storeId}/${table}?payment=failed&order=${order.id}`,
      })
      // Respons proxy yang bukan JSON tidak boleh membuat baris pesanan
      // tertinggal pending tanpa invoice.
      const data = await res.json().catch(() => null)
      return { res, data }
    } catch (error) {
      return { error }
    }
  }

  let attempt = await attemptInvoice(invoiceItems)
  if ((attempt.error || !attempt.res?.ok || !attempt.data?.id) && promoDiscount > 0) {
    console.error('Invoice Xendit berpromo ditolak, mencoba tanpa baris diskon', {
      orderId: order.id,
      message: attempt.error?.message || attempt.data?.message,
    })
    attempt = await attemptInvoice(invoiceItemsWithoutDiscount)
  }

  if (attempt.error) {
    await supabase
      .from('table_orders')
      .update({
        status: 'failed',
        failure_reason: 'gateway_error',
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id)

    console.error('Gagal menghubungi Xendit untuk pesanan meja', {
      orderId: order.id,
      message: attempt.error?.message,
    })
    return NextResponse.json(
      { error: 'Gagal menghubungi pembayaran. Coba lagi.' },
      { status: 502, headers: NO_STORE }
    )
  }

  const xenditRes = attempt.res
  const xenditData = attempt.data

  if (!xenditRes.ok || !xenditData?.id) {
    await supabase
      .from('table_orders')
      .update({
        status: 'failed',
        failure_reason: xenditData?.error_code || 'invoice_failed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id)

    console.error('Gagal membuat invoice pesanan meja', {
      orderId: order.id,
      storeId,
      status: xenditRes.status,
      code: xenditData?.error_code || xenditData?.code,
      message: xenditData?.message,
    })

    return NextResponse.json(
      { error: 'Gagal membuat pembayaran. Coba lagi.' },
      { status: 502, headers: NO_STORE }
    )
  }

  const { error: invoiceSaveError } = await supabase
    .from('table_orders')
    .update({
      xendit_invoice_id: xenditData.id,
      invoice_url: xenditData.invoice_url ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', order.id)

  if (invoiceSaveError) {
    // Pembayaran tetap bisa diselesaikan lewat webhook (external_id), tetapi
    // rekonsiliasi dari halaman status tidak akan menemukan invoice ini.
    console.error('Gagal menyimpan id invoice pesanan meja', {
      orderId: order.id,
      code: invoiceSaveError.code,
      message: invoiceSaveError.message,
    })
  }

  return NextResponse.json(
    {
      orderId: order.id,
      invoiceUrl: xenditData.invoice_url,
      amount,
      subtotal,
      promoDiscount,
      serviceFee,
    },
    { headers: NO_STORE }
  )
}
