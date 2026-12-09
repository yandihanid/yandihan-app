import { createServiceClient } from '@/utils/supabase/service'
import { TABLE_SERVICE_FEE_IDR } from '@/lib/tableOrderFlow'
import { normalizeTheme } from '@/lib/storeTheme'
import { hasOnTableFeature } from '@/lib/plan'
import TableOrderClient from './TableOrderClient'
import TableOrderStatus from './TableOrderStatus'
import styles from './tableOrder.module.css'

export const dynamic = 'force-dynamic'

const PRODUCT_FIELDS = 'id, name, price, stock, stock_mode, is_sub_product, image_url, category'

const PROMO_FIELDS = 'id, name, type, value, product_ids, usage_limit_per_phone, starts_at, ends_at, is_active'

const STORE_FIELDS =
  'id, name, address, phone, on_table_enabled, on_table_until, logo_url, gmaps_review_url, gmaps_review_note, theme_color'

// Bentuk lama, tanpa kolom branding. Dipakai hanya kalau select utama gagal
// karena database belum menjalankan migrasi 0020. Tanpa fallback ini, satu
// migrasi yang belum dijalankan membuat seluruh halaman pesan meja ikut
// gagal — padahal_logo dan pop up rating memang fitur tambahan, bukan syarat
// halaman ini bisa dipakai.
const STORE_FIELDS_WITHOUT_BRANDING = 'id, name, address, phone, on_table_enabled'

// Bentuk dengan branding tapi tanpa tema (migrasi 0023 belum dijalankan).
const STORE_FIELDS_WITHOUT_THEME =
  'id, name, address, phone, on_table_enabled, on_table_until, logo_url, gmaps_review_url, gmaps_review_note'

function Notice({ title, message }) {
  return (
    <main className={styles.statusPage}>
      <div className={styles.statusShell}>
        <section className={styles.statusCard}>
          <h1 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>{title}</h1>
          <p className={styles.statusSub}>{message}</p>
        </section>
      </div>
    </main>
  )
}

export async function generateMetadata({ params }) {
  const { table } = await params
  return {
    title: `Pesan Meja ${table}`,
    robots: { index: false, follow: false },
  }
}

/**
 * Ambil data toko untuk halaman pelanggan.
 *
 * Kalau select utama gagal, ulangi dengan daftar kolom yang lebih pendek:
 * PostgREST menolak seluruh query kalau satu kolom yang diminta belum ada di
 * database (mis. migrasi 0020 / 0023 belum dijalankan). Toko tetap terbaca,
 * hanya logo, setelan rating, dan warna tema yang belum dipakai.
 */
async function loadStore(supabase, storeId) {
  const variants = [STORE_FIELDS, STORE_FIELDS_WITHOUT_THEME, STORE_FIELDS_WITHOUT_BRANDING]

  let last = { data: null, error: null }
  for (const columns of variants) {
    const result = await supabase.from('stores').select(columns).eq('id', storeId).maybeSingle()
    if (!result?.error) return result
    last = result
  }
  return last
}

/**
 * Ambil katalog produk.
 *
 * Kolom `category` hanya ada setelah migrasi 0023. Kalau belum ada, produknya
 * tetap dibaca tanpa kategori -- pemesanan tidak boleh berhenti gara-gara satu
 * migrasi belum dijalankan.
 */
async function loadProducts(supabase, storeId) {
  const withCategory = await supabase
    .from('products')
    .select(PRODUCT_FIELDS)
    .eq('store_id', storeId)
    .order('is_sub_product', { ascending: true })
    .order('name', { ascending: true })

  if (!withCategory?.error) return withCategory

  // Kategori belum ada tetapi stock_mode sudah.
  const withStockMode = await supabase
    .from('products')
    .select('id, name, price, stock, stock_mode, is_sub_product, image_url')
    .eq('store_id', storeId)
    .order('is_sub_product', { ascending: true })
    .order('name', { ascending: true })

  if (!withStockMode?.error) return withStockMode

  const fallback = await supabase
    .from('products')
    .select('id, name, price, stock, is_sub_product, image_url')
    .eq('store_id', storeId)
    .order('is_sub_product', { ascending: true })
    .order('name', { ascending: true })

  return fallback?.error ? withCategory : fallback
}

/**
 * Ambil promo aktif toko ini yang masih dalam periode, untuk picker di
 * halaman order pelanggan. Gagal/query apa pun -> [] supaya pemesanan tetap
 * jalan tanpa promo (diskon selalu dihitung ulang server saat order dibuat
 * dan saat settlement).
 */
async function loadPromos(supabase, storeId) {
  try {
    const { data, error } = await supabase
      .from('promos')
      .select(PROMO_FIELDS)
      .eq('store_id', storeId)
      .eq('is_active', true)
      .order('name', { ascending: true })
    if (error) return []
    const now = new Date()
    return (data || []).filter((p) => {
      if (p.starts_at && new Date(p.starts_at) > now) return false
      if (p.ends_at && new Date(p.ends_at) < now) return false
      return true
    })
  } catch {
    return []
  }
}

export default async function TableOrderPage({ params, searchParams }) {
  const { storeId, table } = await params
  const query = await searchParams
  const tableNumber = Number.parseInt(table, 10)

  const supabase = createServiceClient()
  const tableValid = Number.isFinite(tableNumber) && tableNumber >= 1
  const needsMenu = !query?.order

  // Mulai katalog & meja bersamaan dengan pembacaan toko. `storeId` sudah
  // tersedia dari URL, jadi kedua query itu tidak perlu menunggu toko selesai
  // dibaca. Pada jalur normal halaman ini hanya membayar satu round-trip,
  // bukan dua. Kalau tokonya ternyata tidak valid, hasilnya cukup dibuang.
  const storePromise = loadStore(supabase, storeId)
  const productsPromise = needsMenu ? loadProducts(supabase, storeId) : null
  const promosPromise = needsMenu ? loadPromos(supabase, storeId) : null
  const tablePromise =
    needsMenu && tableValid
      ? supabase
          .from('store_tables')
          .select('table_number, label, note')
          .eq('store_id', storeId)
          .eq('table_number', tableNumber)
          .maybeSingle()
      : null

  const { data: store } = await storePromise

  if (!store) {
    return <Notice title="Toko tidak ditemukan" message="Periksa kembali tautan atau QR yang Anda pindai." />
  }

  const theme = normalizeTheme(store.theme_color)

  if (!hasOnTableFeature(store)) {
    return (
      <Notice
        title="Pemesanan meja belum aktif"
        message="Toko ini belum mengaktifkan fitur On the Table atau masa aktifnya sudah berakhir. Silakan pesan langsung ke kasir."
      />
    )
  }

  if (!tableValid) {
    return (
      <Notice
        title="Nomor meja tidak valid"
        message="Pindai ulang QR code yang ada di meja Anda."
      />
    )
  }

  // Halaman status setelah membayar. Nomor antrean baru muncul di sini setelah
  // pembayaran benar-benar diterima.
  if (query?.order) {
    return (
      <div className="store-theme" data-store-theme={theme}>
        <TableOrderStatus
          orderId={String(query.order)}
          storeId={store.id}
          tableNumber={tableNumber}
          storeName={store.name}
          logoUrl={store.logo_url || null}
          reviewUrl={store.gmaps_review_url || null}
          reviewNote={store.gmaps_review_note || null}
          initialStatus="pending"
        />
      </div>
    )
  }

  const [{ data: products }, { data: tableRow }, promos] = await Promise.all([
    productsPromise,
    tablePromise,
    promosPromise,
  ])

  return (
    <div className="store-theme" data-store-theme={normalizeTheme(store.theme_color)}>
      <TableOrderClient
        store={{
          id: store.id,
          name: store.name,
          address: store.address,
          logoUrl: store.logo_url || null,
        }}
        tableNumber={tableNumber}
        tableLabel={tableRow?.label || tableRow?.note || null}
        products={products || []}
        promos={promos || []}
        serviceFee={TABLE_SERVICE_FEE_IDR}
      />
    </div>
  )
}
