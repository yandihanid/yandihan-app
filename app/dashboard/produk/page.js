import Link from 'next/link'
import { createClient } from '@/utils/supabase/server'
import { Package } from 'lucide-react'
import { verifySession, getMyStore } from '@/lib/dal'
import { collectCategories } from '@/lib/catalog'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import OnboardingChecklist from '../OnboardingChecklist'
import ProductForm from './ProductForm'
import ProductRow from './ProductRow'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Produk',
}

/**
 * Daftar produk toko.
 *
 * Tiga perubahan:
 *
 * 1. `supabase.auth.getUser()` + select `stores` mentah -> verifySession() dan
 *    getMyStore() dari DAL. Query lama memakai `select('*')` lalu mengambil
 *    `stores[0]`, yang mengulang logika "toko mana yang aktif" di tempat kedua;
 *    kalau urutannya nanti berubah di satu tempat saja, dua halaman menampilkan
 *    toko yang berbeda.
 *
 * 2. "Anda belum memiliki toko." tanpa jalan keluar -> OnboardingChecklist yang
 *    sama dengan /dashboard (temuan K5). Kalimat itu benar tapi tidak berguna:
 *    pengguna baru tidak tahu bahwa toko dibuat di /dashboard/settings.
 *
 * 3. Baris tabel pindah ke ProductRow, komponen client. Sebelumnya dua <form
 *    action={serverFn}> dirender langsung di sini dan hasil action-nya
 *    dibuang — setiap penolakan terlihat seperti berhasil (temuan L2).
 *
 * `title` di metadata tidak lagi menulis " - Yandihan" sendiri: root layout
 * sudah memakai template `%s | ${SITE_NAME}`, jadi versi lama menghasilkan
 * "Gudang Produk - Yandihan | Yandihan Kasir".
 */
export default async function GudangProduk({ searchParams }) {
  await verifySession('/dashboard/produk')

  const store = await getMyStore()

  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <OnboardingChecklist store={null} />
      </div>
    )
  }

  const supabase = await createClient()
  const full = await supabase
    .from('products')
    .select('id, name, price, stock, stock_mode, is_sub_product, image_url, category, created_at')
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })

  let productRows = full?.data || []
  let needsCategoryMigration = false
  let needsStockModeMigration = false

  if (full?.error) {
    // Kolom stock_mode (0025) belum ada, tetapi category (0023) ada.
    const withoutStockMode = await supabase
      .from('products')
      .select('id, name, price, stock, is_sub_product, image_url, category, created_at')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })

    if (!withoutStockMode.error) {
      productRows = withoutStockMode.data || []
      needsStockModeMigration = true
    } else {
      // Kategori belum ada; coba stock_mode tanpa kategori.
      const withStockMode = await supabase
        .from('products')
        .select('id, name, price, stock, stock_mode, is_sub_product, image_url, created_at')
        .eq('store_id', store.id)
        .order('created_at', { ascending: false })

      if (!withStockMode.error) {
        productRows = withStockMode.data || []
        needsCategoryMigration = true
      } else {
        // Belum ada keduanya.
        const fallback = await supabase
          .from('products')
          .select('id, name, price, stock, is_sub_product, image_url, created_at')
          .eq('store_id', store.id)
          .order('created_at', { ascending: false })

        if (!fallback.error) {
          productRows = fallback.data || []
          needsCategoryMigration = true
          needsStockModeMigration = true
        }
      }
    }
  }

  // Kategori yang sudah dipakai toko, dipakai sebagai pilihan cepat di form
  // tambah produk dan di baris produk. Tidak perlu tabel kategori sendiri:
  // kategori yang belum dipakai produk mana pun tidak berguna.
  const categories = collectCategories(productRows)

  const params = (await searchParams) || {}
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 80) : ''
  const rawCategory = typeof params.category === 'string' ? params.category.trim() : ''
  const category = categories.includes(rawCategory) ? rawCategory : ''
  const hasFilter = Boolean(q || category)
  const normalizedQuery = q.toLowerCase()
  const filteredRows = productRows.filter((product) => {
    if (category && (product.category || '') !== category) return false
    if (!normalizedQuery) return true
    return `${product.name || ''} ${product.category || ''}`.toLowerCase().includes(normalizedQuery)
  })

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <h2>Produk</h2>

      {needsCategoryMigration && (
        <Alert variant="warning" live={false}>
          Kolom kategori produk belum tersedia. Jalankan migrasi 0023 di Supabase untuk
          mengelompokkan menu per kategori.
        </Alert>
      )}

      {needsStockModeMigration && (
        <Alert variant="warning" live={false}>
          Kolom mode stok belum tersedia. Jalankan migrasi 0025 supaya produk bisa
          memakai stok resep (bahan baku) selain stok produk langsung.
        </Alert>
      )}

      <details className="card" open={productRows.length === 0} style={{ padding: '1rem' }}>
        <summary style={{ cursor: 'pointer', fontWeight: '600' }}>Tambah Produk Baru</summary>
        <div style={{ marginTop: '1rem' }}>
          <ProductForm storeId={store.id} categories={categories} />
        </div>
      </details>

      {productRows.length > 0 && (
        <form
          method="get"
          role="search"
          className="card"
          style={{ padding: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}
        >
          <label className="form-group" style={{ flex: '2 1 240px', margin: 0 }}>
            <span className="label">Cari produk</span>
            <input
              className="input"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Nama atau kategori..."
            />
          </label>

          <label className="form-group" style={{ flex: '1 1 180px', margin: 0 }}>
            <span className="label">Kategori</span>
            <select className="input" name="category" defaultValue={category}>
              <option value="">Semua kategori</option>
              {categories.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>

          <button className="btn btn-primary" type="submit">Cari</button>
          {hasFilter && (
            <Link href="/dashboard/produk" className="btn btn-secondary">Reset</Link>
          )}
        </form>
      )}

      <section className="card">
        <h3>
          Daftar Produk ({hasFilter ? `${filteredRows.length} dari ${productRows.length}` : productRows.length})
        </h3>
        {filteredRows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Nama Produk</th>
                  <th>Kategori</th>
                  <th>Harga Satuan</th>
                  <th>Stok / Mode</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((product) => (
                  <ProductRow key={product.id} product={product} categories={categories} />
                ))}
              </tbody>
            </table>
          </div>
        ) : productRows.length === 0 ? (
          <EmptyState
            icon={<Package size={32} aria-hidden="true" />}
            title="Belum ada produk"
          >
            Tambahkan minimal satu produk lewat form di atas supaya kasir punya
            sesuatu untuk dijual.
          </EmptyState>
        ) : (
          <EmptyState
            icon={<Package size={32} aria-hidden="true" />}
            title="Tidak ada produk yang cocok"
          >
            Coba kata kunci atau kategori lain, atau{' '}
            <Link href="/dashboard/produk">reset filter</Link>.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
