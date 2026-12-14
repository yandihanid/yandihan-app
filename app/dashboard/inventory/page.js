import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import InventoryLocked from './InventoryLocked'
import {
  INGREDIENT_PAGE_SIZE,
  listHref,
  parsePage,
  readParam,
  sanitizeSearch,
} from '@/lib/listing'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import Pagination from '@/components/ui/Pagination'
import IngredientForm from './IngredientForm'
import IngredientRow from './IngredientRow'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Bahan Baku',
}

export default async function InventoryPage({ searchParams }) {
  await verifySession('/dashboard/inventory')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Bahan Baku</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum mengelola bahan baku.
        </Alert>
      </div>
    )
  }

  if (!hasInventoryFeature(store)) return <InventoryLocked />

  const params = (await searchParams) || {}
  const page = parsePage(readParam(params, 'page'))
  const query = sanitizeSearch(readParam(params, 'q'))
  const supabase = await createClient()

  // Daftar dibatasi satu halaman di database. Sebelumnya semua bahan baku
  // diambil sekaligus, lalu setiap baris menjadi komponen client dengan form
  // sendiri -- halaman makin berat seiring bertambahnya bahan baku.
  let ingredientsQuery = supabase
    .from('ingredients')
    .select('id, name, unit, current_qty, min_qty, created_at', { count: 'exact' })
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
    .range(
      (page - 1) * INGREDIENT_PAGE_SIZE,
      page * INGREDIENT_PAGE_SIZE - 1
    )

  if (query) ingredientsQuery = ingredientsQuery.ilike('name', `%${query}%`)

  // Query kedua hanya mengambil dua kolom angka untuk kartu ringkasan. Kalau
  // ikut memakai halaman, angka "stok menipis" berubah setiap pindah halaman.
  const [ingredientsResult, statsResult] = await Promise.all([
    ingredientsQuery,
    supabase
      .from('ingredients')
      .select('current_qty, min_qty', { count: 'exact' })
      .eq('store_id', store.id),
  ])

  const needsMigration = Boolean(ingredientsResult.error || statsResult.error)
  const ingredientRows = needsMigration ? [] : (ingredientsResult.data || [])
  const totalIngredients = needsMigration ? 0 : (statsResult.count ?? 0)
  const filteredTotal = needsMigration ? 0 : (ingredientsResult.count ?? 0)
  const totalPages = Math.max(1, Math.ceil(filteredTotal / INGREDIENT_PAGE_SIZE))

  if (filteredTotal > 0 && page > totalPages) {
    redirect(listHref('/dashboard/inventory', { q: query }, totalPages))
  }

  const lowStockCount = needsMigration
    ? 0
    : (statsResult.data || []).filter(
        (i) => Number(i.current_qty ?? 0) <= Number(i.min_qty ?? 0)
      ).length

  const firstRow = ingredientRows.length
    ? (page - 1) * INGREDIENT_PAGE_SIZE + 1
    : 0
  const lastRow = ingredientRows.length ? firstRow + ingredientRows.length - 1 : 0

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 className="dashboard-page-title">Bahan Baku</h2>
          <p style={{ color: 'var(--text-muted)' }}>{store.name}</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link href="/dashboard/inventory/recipes" className="btn btn-primary">
            Atur Resep
          </Link>
          <Link href="/dashboard/inventory/opname" className="btn btn-secondary">
            Stok Opname
          </Link>
          <Link href="/dashboard/inventory/ledger" className="btn btn-secondary">
            Kartu Stok
          </Link>
        </div>
      </div>

      {needsMigration && (
        <Alert variant="warning" live={false}>
          Tabel bahan baku belum tersedia. Jalankan migrasi 0025, 0026, dan 0027 di
          Supabase SQL Editor lalu muat ulang halaman ini.
        </Alert>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
        <div className="card" style={{ padding: '1.25rem' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: 0 }}>
            Total Bahan Baku
          </p>
          <p style={{ fontSize: '1.5rem', fontWeight: '700', marginTop: '0.25rem' }}>
            {totalIngredients}
          </p>
        </div>
        <div className="card" style={{ padding: '1.25rem' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: 0 }}>
            Stok Menipis
          </p>
          <p style={{ fontSize: '1.5rem', fontWeight: '700', marginTop: '0.25rem', color: lowStockCount > 0 ? 'var(--danger-color)' : 'inherit' }}>
            {lowStockCount}
          </p>
        </div>
      </div>

      <section className="card">
        <h3>Tambah Bahan Baku</h3>
        <IngredientForm storeId={store.id} />
      </section>

      {(totalIngredients > 0 || query) && (
        <form
          method="get"
          role="search"
          className="card"
          style={{ padding: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}
        >
          <label className="form-group" style={{ flex: '1 1 240px', margin: 0 }}>
            <span className="label">Cari bahan baku</span>
            <input
              className="input"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Nama bahan baku..."
            />
          </label>
          <button className="btn btn-primary" type="submit">Cari</button>
          {query && (
            <Link href="/dashboard/inventory" className="btn btn-secondary">Reset</Link>
          )}
        </form>
      )}

      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3 style={{ margin: 0 }}>
            Daftar Bahan Baku ({filteredTotal}
            {query ? ` dari ${totalIngredients}` : ''})
          </h3>
          {ingredientRows.length > 0 && (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Menampilkan {firstRow}–{lastRow} dari {filteredTotal}
            </p>
          )}
        </div>

        {ingredientRows.length ? (
          <>
            <div className="table-scroll" style={{ marginTop: '1rem' }}>
              <table>
                <thead>
                  <tr>
                    <th>Nama Bahan Baku</th>
                    <th>Satuan</th>
                    <th>Stok Saat Ini</th>
                    <th>Stok Minimum</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {ingredientRows.map((ingredient) => (
                    <IngredientRow
                      key={ingredient.id}
                      ingredient={ingredient}
                      storeId={store.id}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              pathname="/dashboard/inventory"
              params={{ q: query }}
              page={page}
              totalPages={totalPages}
              label="Navigasi halaman bahan baku"
            />
          </>
        ) : query ? (
          <EmptyState
            icon={
              <span aria-hidden="true" style={{ fontSize: '32px' }}>🔎</span>
            }
            title="Tidak ada bahan baku yang cocok"
          >
            Coba kata kunci lain, atau{' '}
            <Link href="/dashboard/inventory">tampilkan semua bahan baku</Link>.
          </EmptyState>
        ) : (
          <EmptyState
            icon={
              <span aria-hidden="true" style={{ fontSize: '32px' }}>📦</span>
            }
            title="Belum ada bahan baku"
          >
            Tambahkan minimal satu bahan baku lewat form di atas supaya bisa
            dicatat di resep dan stok opname.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
