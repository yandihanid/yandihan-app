import { NextResponse } from 'next/server'
import { authorizeCashier, readCashierToken, tokenBucket } from '@/lib/cashierAuth'
import { checkRateLimit, tooManyRequests, clientIp } from '@/lib/rateLimit'

// Perubahan dari versi sebelumnya:
//   * token dibaca dari header x-cashier-token, bukan `?token=` (query string
//     bocor lewat Referer, log proxy, dan cache key service worker)
//   * ada rate limit -- sebelumnya token bisa di-brute-force tanpa batas
//   * select menyertakan require_customer_name dan waiting_list_enabled.
//     Tanpa itu toggle di halaman settings tidak pernah berefek (temuan B8)
//   * akses layar kasir ditegakkan sesi login per akun (lib/cashierAuth.js),
//     bukan pengikatan perangkat
//   * .single() -> .maybeSingle() supaya token tak dikenal bukan error 500

const STORE_FIELDS =
  'id, name, subscription_tier, subscription_end_date, receipt_required, ' +
  'require_customer_name, waiting_list_enabled, ' +
  'pelanggan_enabled, visit_threshold, discount_percent'

const NO_STORE = { 'cache-control': 'private, no-store' }

export async function GET(req) {
  const token = readCashierToken(req)
  if (!token) {
    return NextResponse.json({ error: 'Token kasir diperlukan' }, { status: 400, headers: NO_STORE })
  }

  // Dua lapis: per token (klien sah yang terlalu sering refresh) dan per IP
  // (penebak token, yang setiap percobaannya memakai token berbeda).
  const perToken = await checkRateLimit(tokenBucket('cashier:token', token), {
    limit: 60,
    windowSeconds: 60,
  })
  if (!perToken.allowed) return tooManyRequests(perToken.retryAfter)

  const perIp = await checkRateLimit(`cashier:ip:${clientIp(req)}`, {
    limit: 30,
    windowSeconds: 60,
  })
  if (!perIp.allowed) return tooManyRequests(perIp.retryAfter)

  const auth = await authorizeCashier(
    req,
    `id, name, store_id, stores!inner(${STORE_FIELDS})`
  )
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE })
  }

  const { cashier, supabase } = auth

  // Kolom `category` baru ada setelah migrasi 0023 dan `stock_mode` setelah
  // 0025. Coba bentuk terlengkap dulu, lalu turun bertahap supaya layar kasir
  // tidak pernah kosong hanya karena satu migrasi belum dijalankan.
  const withCategory = await supabase
    .from('products')
    .select('id, name, price, stock, stock_mode, is_sub_product, image_url, category')
    .eq('store_id', cashier.store_id)
    .order('name', { ascending: true })

  let products = withCategory?.data || []
  if (withCategory?.error) {
    const withStockMode = await supabase
      .from('products')
      .select('id, name, price, stock, stock_mode, is_sub_product, image_url')
      .eq('store_id', cashier.store_id)
      .order('name', { ascending: true })

    if (!withStockMode?.error) {
      products = withStockMode.data || []
    } else {
      const fallback = await supabase
        .from('products')
        .select('id, name, price, stock, is_sub_product, image_url')
        .eq('store_id', cashier.store_id)
        .order('name', { ascending: true })
      products = fallback?.data || []
    }
  }

  // Token link tidak ikut terkirim balik ke browser di select ini; yang
  // dikembalikan hanya profil kasir yang sesi loginnya sudah terverifikasi.
  return NextResponse.json(
    {
      id: cashier.id,
      name: cashier.name,
      store_id: cashier.store_id,
      stores: cashier.stores,
      products: products || [],
    },
    { headers: NO_STORE }
  )
}
