import Link from 'next/link'
import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import InventoryLocked from '../InventoryLocked'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import RecipeForm from './RecipeForm'
import RecipeRow from './RecipeRow'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Resep Produk',
}

export default async function RecipesPage() {
  await verifySession('/dashboard/inventory/recipes')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Resep Produk</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum mengatur resep.
        </Alert>
      </div>
    )
  }

  if (!hasInventoryFeature(store)) return <InventoryLocked />

  const supabase = await createClient()

  // Ketiga query independen, jadi jalankan bersamaan. Sebelumnya berurutan:
  // tiga round-trip Supabase yang membuat halaman terasa lambat.
  const [
    { data: products, error: productsError },
    { data: recipes, error: recipesError },
    { data: ingredients, error: ingredientsError },
  ] = await Promise.all([
    // Produk toko (yang bukan sub-produk).
    supabase
      .from('products')
      .select('id, name, stock_mode, price, stock, is_sub_product, created_at')
      .eq('store_id', store.id)
      .eq('is_sub_product', false)
      .order('name', { ascending: true }),
    // Semua resep toko.
    supabase
      .from('product_recipes')
      .select('id, product_id, ingredient_id, qty_per_portion, unit')
      .eq('store_id', store.id),
    // Semua bahan baku toko (untuk pilihan di form resep).
    supabase
      .from('ingredients')
      .select('id, name, unit')
      .eq('store_id', store.id)
      .order('name', { ascending: true }),
  ])

  let productRows = products || []
  let recipeRows = recipes || []
  let ingredientRows = ingredients || []
  let needsMigration = false

  if (productsError || recipesError || ingredientsError) {
    needsMigration = true
    productRows = []
    recipeRows = []
    ingredientRows = []
  }

  // Kelompokkan resep per produk.
  const recipesByProduct = new Map()
  for (const recipe of recipeRows) {
    if (!recipesByProduct.has(recipe.product_id)) {
      recipesByProduct.set(recipe.product_id, [])
    }
    recipesByProduct.get(recipe.product_id).push(recipe)
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 className="dashboard-page-title">Resep Produk</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Hubungkan produk pada halaman Produk ke bahan baku.
            <br />
            <strong>Satuan/Titipan</strong> = stok dihitung per produk (termasuk
            barang titipan). <strong>Resep</strong> = stok dihitung dari bahan baku
            dan otomatis terpotong saat terjual.
          </p>
        </div>
        <Link href="/dashboard/inventory" className="btn btn-secondary">
          Kembali ke Bahan Baku
        </Link>
      </div>

      {needsMigration && (
        <Alert variant="warning" live={false}>
          Tabel resep/bahan baku belum tersedia. Jalankan migrasi 0025, 0026, dan 0027
          di Supabase SQL Editor lalu muat ulang halaman ini.
        </Alert>
      )}

      <section className="card">
        <h3>Tambah / Edit Resep</h3>
        <RecipeForm
          storeId={store.id}
          products={productRows}
          ingredients={ingredientRows}
          existingRecipes={recipeRows}
        />
      </section>

      <section className="card">
        <h3>Daftar Resep per Produk</h3>
        {productRows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Mode Stok</th>
                  <th>Stok Satuan/Titipan</th>
                  <th>Bahan Baku (per porsi)</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {productRows.map((product) => (
                  <RecipeRow
                    key={product.id}
                    product={product}
                    recipes={recipesByProduct.get(product.id) || []}
                    ingredients={ingredientRows}
                    storeId={store.id}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={
              <span aria-hidden="true" style={{ fontSize: '32px' }}>🍽️</span>
            }
            title="Belum ada produk"
          >
            Tambahkan produk dulu di Gudang Produk (/dashboard/produk) sebelum
            mengatur resep.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
