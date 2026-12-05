import Link from 'next/link'
import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import IngredientForm from './IngredientForm'
import IngredientRow from './IngredientRow'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Bahan Baku',
}

export default async function InventoryPage() {
  await verifySession('/dashboard/inventory')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Bahan Baku</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum mengelola bahan baku.
        </Alert>
      </div>
    )
  }

  const supabase = await createClient()
  const { data: ingredients, error: ingredientsError } = await supabase
    .from('ingredients')
    .select('id, name, unit, current_qty, min_qty, created_at')
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })

  let ingredientRows = ingredients || []
  let needsMigration = false

  if (ingredientsError) {
    // Tabel ingredients belum ada (migrasi 0025 belum dijalankan).
    needsMigration = true
    ingredientRows = []
  }

  const lowStockCount = ingredientRows.filter(
    (i) => Number(i.current_qty ?? 0) <= Number(i.min_qty ?? 0)
  ).length

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '600' }}>Bahan Baku</h2>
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
            {ingredientRows.length}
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

      <section className="card">
        <h3>Daftar Bahan Baku ({ingredientRows.length})</h3>
        {ingredientRows.length ? (
          <div className="table-scroll">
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
