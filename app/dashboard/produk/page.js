import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { Package } from 'lucide-react'
import { verifySession, getMyStore } from '@/lib/dal'
import { collectCategories } from '@/lib/catalog'
import {
  PRODUCT_PAGE_SIZE,
  listHref,
  parsePage,
  readParam,
  sanitizeSearch,
} from '@/lib/listing'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import Pagination from '@/components/ui/Pagination'
import OnboardingChecklist from '../OnboardingChecklist'
import ProductForm from './ProductForm'
import ProductRow from './ProductRow'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Produk',
}

const PRODUCT_COLUMNS =
  'id, name, price, stock, stock_mode, is_sub_product, image_url, category, created_at'
const PRODUCT_COLUMNS_WITHOUT_STOCK_MODE =
  'id, name, price, stock, is_sub_product, image_url, category, created_at'
const PRODUCT_COLUMNS_WITHOUT_CATEGORY =
  'id, name, price, stock, stock_mode, is_sub_product, image_url, created_at'
const PRODUCT_COLUMNS_MINIMAL =
  'id, name, price, stock, is_sub_product, image_url, created_at'

/**
 * Daftar produk toko.
 *
 * Sejak tahap 4, pencarian, filter kategori, dan pagination dikerjakan di
 * database. Sebelumnya seluruh produk (termasuk foto data URL) diambil lalu
 * difilter di browser; satu toko dengan banyak foto bisa mengirim payload
 * sangat besar hanya untuk menampilkan beberapa baris.
 *
 * Fallback kolom tetap dipertahankan untuk database lama: `category` baru ada
 * di migrasi 0023 dan `stock_mode` di 0025. Hanya jalur normal yang dijalankan
 * pada database yang sudah lengkap.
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

  const params = (await searchParams) || {}
  const page = parsePage(readParam(params, 'page'))
  const q = sanitizeSearch(readParam(params, 'q'))
  const category = sanitizeSearch(readParam(params, 'category'), 60)
  const offset = (page - 1) * PRODUCT_PAGE_SIZE

  const supabase = await createClient()

  async function loadProducts({ columns, withCategory }) {
    let query = supabase
      .from('products')
      .select(columns, { count: 'exact' })
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + PRODUCT_PAGE_SIZE - 1)

    if (withCategory && category) query = query.eq('category', category)
    if (q) query = query.ilike('name', `%${q}%`)
    return query
  }

  // Ketiganya independen. Daftar kategori hanya satu kolom dan dipakai untuk
  // pilihan cepat di form/baris; hitungan total dipakai untuk teks "x dari y".
  const [fullResult, categoryListResult, totalResult] = await Promise.all([
    loadProducts({ columns: PRODUCT_COLUMNS, withCategory: true }),
    supabase
      .from('products')
      .select('category')
      .eq('store_id', store.id),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', store.id),
  ])

  let result = fullResult
  let needsCategoryMigration = Boolean(categoryListResult.error)
  let needsStockModeMigration = false

  if (result.error) {
    // Kolom stock_mode (0025) belum ada, tetapi category (0023) ada.
    const withoutStockMode = await loadProducts({
      columns: PRODUCT_COLUMNS_WITHOUT_STOCK_MODE,
      withCategory: true,
    })

    if (!withoutStockMode.error) {
      result = withoutStockMode
      needsStockModeMigration = true
    } else {
      // Kategori belum ada; coba stock_mode tanpa kategori.
      const withStockMode = await loadProducts({
        columns: PRODUCT_COLUMNS_WITHOUT_CATEGORY,
        withCategory: false,
      })

      if (!withStockMode.error) {
        result = withStockMode
        needsCategoryMigration = true
      } else {
        // Belum ada keduanya.
        const fallback = await loadProducts({
          columns: PRODUCT_COLUMNS_MINIMAL,
          withCategory: false,
        })

        if (!fallback.error) {
          result = fallback
          needsCategoryMigration = true
          needsStockModeMigration = true
        }
      }
    }
  }

  const productRows = result.error ? [] : (result.data || [])
  const filteredTotal = result.error ? 0 : (result.count ?? productRows.length)
  const totalProducts = totalResult.error ? null : (totalResult.count ?? productRows.length)
  const totalPages = Math.max(1, Math.ceil(filteredTotal / PRODUCT_PAGE_SIZE))

  // Kalau kolom kategori belum ada, filter kategori memang tidak bisa
  // diterapkan. Kosongkan supaya UI tidak menampilkan filter yang diabaikan.
  const activeCategory = needsCategoryMigration ? '' : category
  const hasFilter = Boolean(q || activeCategory)

  if (filteredTotal > 0 && page > totalPages) {
    redirect(listHref('/dashboard/produk', { q, category: activeCategory }, totalPages))
  }

  // Kategori yang sudah dipakai toko, dipakai sebagai pilihan cepat di form
  // tambah produk dan di baris produk. Tidak perlu tabel kategori sendiri:
  // kategori yang belum dipakai produk mana pun tidak berguna.
  const categories = collectCategories(categoryListResult.data || [])

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <h2 className="dashboard-page-title">Produk</h2>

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

      <details className="card" open={productRows.length === 0 && !hasFilter} style={{ padding: '1rem' }}>
        <summary style={{ cursor: 'pointer', fontWeight: '600' }}>Tambah Produk Baru</summary>
        <div style={{ marginTop: '1rem' }}>
          <ProductForm storeId={store.id} categories={categories} />
        </div>
      </details>

      {((totalProducts ?? filteredTotal) > 0 || hasFilter) && (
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
              placeholder="Nama produk..."
            />
          </label>

          <label className="form-group" style={{ flex: '1 1 180px', margin: 0 }}>
            <span className="label">Kategori</span>
            <select className="input" name="category" defaultValue={activeCategory}>
              <option value="">Semua kategori</option>
              {categories.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
              {activeCategory && !categories.includes(activeCategory) && (
                <option value={activeCategory}>{activeCategory}</option>
              )}
            </select>
          </label>

          <button className="btn btn-primary" type="submit">Cari</button>
          {hasFilter && (
            <Link href="/dashboard/produk" className="btn btn-secondary">Reset</Link>
          )}
        </form>
      )}

      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3 style={{ margin: 0 }}>
            Daftar Produk ({filteredTotal}
            {hasFilter && totalProducts !== null ? ` dari ${totalProducts}` : ''})
          </h3>
          {productRows.length > 0 && (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Menampilkan {offset + 1}–{offset + productRows.length} dari {filteredTotal}
            </p>
          )}
        </div>

        {productRows.length ? (
          <>
            <div className="table-scroll" style={{ marginTop: '1rem' }}>
              <table className="produk-table">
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
                  {productRows.map((product) => (
                    <ProductRow key={product.id} product={product} categories={categories} />
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              pathname="/dashboard/produk"
              params={{ q, category: activeCategory }}
              page={page}
              totalPages={totalPages}
              label="Navigasi halaman produk"
            />
          </>
        ) : hasFilter ? (
          <EmptyState
            icon={<Package size={32} aria-hidden="true" />}
            title="Tidak ada produk yang cocok"
          >
            Coba kata kunci atau kategori lain, atau{' '}
            <Link href="/dashboard/produk">reset filter</Link>.
          </EmptyState>
        ) : (
          <EmptyState
            icon={<Package size={32} aria-hidden="true" />}
            title="Belum ada produk"
          >
            Tambahkan minimal satu produk lewat form di atas supaya kasir punya
            sesuatu untuk dijual.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
