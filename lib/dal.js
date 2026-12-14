// Data Access Layer.
//
// Kenapa file ini ada: sebelumnya setiap route/action harus ingat sendiri
// memanggil getUser() dan memfilter kepemilikan. Beberapa lupa
// (app/dashboard/produk/actions.js tidak punya cek sama sekali) dan satu
// setengah-lupa (addCashier punya getUser() tapi lookup toko tanpa filter
// user_id). Di sini pemeriksaannya jadi satu tempat.
//
// PENTING: cek auth tidak boleh hanya ada di app/dashboard/layout.js.
// Karena Partial Rendering, layout tidak ikut re-render saat navigasi antar
// route di bawahnya, jadi pemeriksaan harus dekat sumber data — yaitu di sini
// (node_modules/next/dist/docs/01-app/02-guides/authentication.md:1348-1356).
//
// proxy.js hanya gate optimistik dan tidak menggantikan file ini.
import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { hasInventoryFeature } from '@/lib/plan'

/**
 * User terverifikasi atau null.
 *
 * getClaims() dipakai lebih dulu karena bisa memverifikasi JWT secara lokal
 * (tanpa round-trip ke Auth server) saat proyek Supabase memakai signing key
 * asimetris. Kalau proyek masih memakai secret simetris / JWKS belum tersedia,
 * getClaims() otomatis melakukan verifikasi ke server seperti getUser(), jadi
 * tidak ada penurunan keamanan. getUser() tetap dipakai sebagai fallback kalau
 * getClaims() tidak mengembalikan claims.
 *
 * cache() membuat satu request hanya sekali per render pass, jadi aman
 * dipanggil berulang dari beberapa komponen/action.
 */
export const getCurrentUser = cache(async function getCurrentUser() {
  const supabase = await createClient()

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims()
  const claims = claimsData?.claims
  if (!claimsError && claims?.sub) {
    return {
      id: claims.sub,
      email: claims.email ?? null,
      role: claims.role ?? 'authenticated',
      app_metadata: claims.app_metadata ?? {},
      user_metadata: claims.user_metadata ?? {},
    }
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error) return null
  return user ?? null
})

/** Untuk page/layout: tidak login -> redirect. Selalu mengembalikan user. */
export async function verifySession(returnTo) {
  const user = await getCurrentUser()
  if (!user) {
    redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : '/login')
  }
  return user
}

/**
 * Untuk server action / route handler: jangan redirect, tapi kembalikan
 * bentuk yang bisa diteruskan sebagai { error } ke UI.
 */
export async function requireUser() {
  const user = await getCurrentUser()
  if (!user) return { user: null, error: 'Sesi berakhir. Silakan masuk kembali.' }
  return { user, error: null }
}

const STORE_COLUMNS =
  'id, name, address, phone, user_id, unique_code, cashier_token, subscription_tier, subscription_end_date, trial_ends_at, receipt_required, require_customer_name, waiting_list_enabled, pelanggan_enabled, visit_threshold, discount_percent, on_table_enabled, on_table_until, inventory_enabled, inventory_until, logo_url, gmaps_review_url, gmaps_review_note, theme_color, receipt_printer, created_at'

// Bentuk lengkap sebelum add-on Inventory (migrasi 0034). Dipakai kalau
// database belum menjalankan migrasi itu: PostgREST menolak SELURUH query
// ketika satu kolom belum ada, dan DAL yang gagal diam-diam akan membuat toko
// terlihat "belum ada" -- pemilik lalu membuat toko kedua.
const STORE_COLUMNS_WITHOUT_INVENTORY =
  'id, name, address, phone, user_id, unique_code, cashier_token, subscription_tier, subscription_end_date, trial_ends_at, receipt_required, require_customer_name, waiting_list_enabled, pelanggan_enabled, visit_threshold, discount_percent, on_table_enabled, on_table_until, logo_url, gmaps_review_url, gmaps_review_note, theme_color, receipt_printer, created_at'

// Bentuk lama tanpa kolom branding (migrasi 0020). Dipakai sebagai query
// cadangan: kalau kolom belum ada, PostgREST menolak seluruh query, dan DAL
// yang gagal diam-diam akan membuat toko terlihat "belum ada" -- pemilik
// lalu membuat toko kedua.
const STORE_COLUMNS_WITHOUT_THEME =
  'id, name, address, phone, user_id, unique_code, cashier_token, subscription_tier, subscription_end_date, receipt_required, require_customer_name, waiting_list_enabled, pelanggan_enabled, visit_threshold, discount_percent, on_table_enabled, on_table_until, logo_url, gmaps_review_url, gmaps_review_note, created_at'

// Bentuk paling lama: tanpa branding (0020) dan tanpa tema/ukuran printer
// (0023). Dipakai kalau database belum menjalankan salah satu dari keduanya.
const STORE_COLUMNS_WITHOUT_BRANDING =
  'id, name, address, phone, user_id, unique_code, cashier_token, subscription_tier, subscription_end_date, receipt_required, require_customer_name, waiting_list_enabled, pelanggan_enabled, visit_threshold, discount_percent, on_table_enabled, created_at'

/**
 * Query tabel `stores`, dicoba dari daftar kolom paling lengkap ke paling
 * minimal.
 *
 * `apply` menerima builder PostgREST dan harus mengembalikan sesuatu yang
 * bisa di-await (hasil maybeSingle() atau builder biasa).
 *
 * Urutan fallback penting: PostgREST menolak SELURUH query kalau satu kolom
 * yang diminta belum ada, jadi daftar kolom harus turun dari yang paling
 * lengkap ke yang paling sedikit kolom baru.
 */
async function selectStores(supabase, apply) {
  const variants = [
    STORE_COLUMNS,
    STORE_COLUMNS_WITHOUT_INVENTORY,
    STORE_COLUMNS_WITHOUT_THEME,
    STORE_COLUMNS_WITHOUT_BRANDING,
  ]

  let last = { data: null, error: null }
  for (const columns of variants) {
    const result = await apply(supabase.from('stores').select(columns))
    if (!result?.error) return result
    last = result
  }
  return last
}

/**
 * Toko milik user yang sedang login. maybeSingle() + order+limit, bukan
 * single(): user dengan >1 toko dulu kena PGRST116 dan terlempar bolak-balik
 * ke /dashboard/settings (temuan C11).
 * Mengembalikan null kalau belum punya toko — itu keadaan normal untuk user baru.
 */
export const getMyStore = cache(async function getMyStore() {
  const user = await getCurrentUser()
  if (!user) return null

  const supabase = await createClient()
  const { data } = await selectStores(supabase, (query) =>
    query
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
  )

  return data ?? null
})

/**
 * Semua toko milik user (untuk pemilih cabang nanti). Tetap satu tempat
 * supaya filter user_id tidak pernah lupa dipasang.
 */
export const getMyStores = cache(async function getMyStores() {
  const user = await getCurrentUser()
  if (!user) return []

  const supabase = await createClient()
  const { data } = await selectStores(supabase, (query) =>
    query.eq('user_id', user.id).order('created_at', { ascending: true })
  )

  return data ?? []
})

/**
 * Pastikan storeId kiriman client benar-benar milik user.
 * Filter dilakukan di query (.eq('user_id')), bukan dibandingkan setelah
 * baris diambil — jadi tidak ada jalur di mana row toko orang lain sempat
 * terbaca.
 */
export async function requireStoreOwnership(storeId) {
  const { user, error } = await requireUser()
  if (error) return { store: null, user: null, error }
  if (!storeId) return { store: null, user, error: 'ID toko tidak valid' }

  const supabase = await createClient()
  const { data: store } = await selectStores(supabase, (query) =>
    query.eq('id', storeId).eq('user_id', user.id).maybeSingle()
  )

  if (!store) return { store: null, user, error: 'Toko tidak ditemukan atau bukan milik Anda' }
  return { store, user, error: null }
}

/**
 * Pastikan storeId milik user DAN add-on Inventory sedang aktif.
 *
 * Dipakai oleh semua server action inventory. Gerbang di halaman saja tidak
 * cukup: server action bisa dipanggil langsung tanpa melewati render halaman.
 */
export async function requireInventoryAccess(storeId) {
  const result = await requireStoreOwnership(storeId)
  if (result.error) return result

  if (!hasInventoryFeature(result.store)) {
    return {
      ...result,
      error: 'Add-on Inventory Gudang belum aktif. Aktifkan dari halaman Langganan.',
    }
  }

  return result
}

/**
 * Pastikan produk milik toko user. Pola stores!inner(user_id) diambil dari
 * deleteCashier yang sudah benar (app/dashboard/settings/actions.js:51-59).
 */
export async function requireProductOwnership(productId) {
  const { user, error } = await requireUser()
  if (error) return { product: null, user: null, error }
  if (!productId) return { product: null, user, error: 'ID produk tidak valid' }

  const supabase = await createClient()
  const { data: product } = await supabase
    .from('products')
    .select('id, store_id, name, price, stock, is_sub_product, category, stores!inner(user_id)')
    .eq('id', productId)
    .eq('stores.user_id', user.id)
    .maybeSingle()

  if (!product) return { product: null, user, error: 'Produk tidak ditemukan atau bukan milik Anda' }
  return { product, user, error: null }
}

/** Pastikan kasir milik toko user. */
export async function requireCashierOwnership(cashierId) {
  const { user, error } = await requireUser()
  if (error) return { cashier: null, user: null, error }
  if (!cashierId) return { cashier: null, user, error: 'ID kasir tidak valid' }

  const supabase = await createClient()
  const { data: cashier } = await supabase
    .from('cashiers')
    .select('id, store_id, name, stores!inner(user_id)')
    .eq('id', cashierId)
    .eq('stores.user_id', user.id)
    .maybeSingle()

  if (!cashier) return { cashier: null, user, error: 'Kasir tidak ditemukan atau bukan milik Anda' }
  return { cashier, user, error: null }
}

/**
 * Status onboarding satu toko: sudah ada produk? kasir? transaksi? (temuan K5)
 *
 * head: true + count: 'exact' meminta PostgREST mengirim jumlah baris di header
 * Content-Range tanpa satu pun baris di body — yang dibutuhkan checklist cuma
 * "ada atau tidak", jadi menarik barisnya hanya membuang bandwidth.
 *
 * Link kasir sekarang milik toko (stores.cashier_token), bukan milik baris
 * kasir pertama, jadi tokennya diambil dari tabel stores.
 *
 * Keempat query jalan berbarengan lewat Promise.all: semuanya independen, dan
 * berurutan berarti empat round-trip ke Supabase sebelum halaman bisa dirender.
 *
 * cache() supaya /dashboard dan /dashboard/pelanggan yang memanggilnya di
 * request yang sama tidak menghitung dua kali.
 */
export const getOnboardingState = cache(async function getOnboardingState(storeId) {
  if (!storeId) {
    return { productCount: 0, cashierCount: 0, transactionCount: 0, cashierToken: null }
  }

  const supabase = await createClient()
  const [products, cashiers, transactions, store] = await Promise.all([
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('store_id', storeId),
    supabase
      .from('cashiers')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId),
    supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId),
    supabase.from('stores').select('cashier_token').eq('id', storeId).maybeSingle(),
  ])

  return {
    productCount: products.count ?? 0,
    cashierCount: cashiers.count ?? 0,
    transactionCount: transactions.count ?? 0,
    cashierToken: store.data?.cashier_token ?? null,
  }
})
