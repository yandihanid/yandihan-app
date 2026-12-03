'use server'

// Data Access Layer untuk resep / BOM produk.
// Semua action lewat lib/dal.js agar pemeriksaan kepemilikan toko tidak pernah
// lupa dipasang.

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireStoreOwnership } from '@/lib/dal'

export async function addRecipe(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const productId = formData.get('productId')
  const ingredientId = formData.get('ingredientId')
  const qtyPerPortion = formData.get('qtyPerPortion')
  const unit = String(formData.get('unit') || 'pcs').trim()

  if (!productId) return { error: 'Produk wajib dipilih' }
  if (!ingredientId) return { error: 'Bahan baku wajib dipilih' }
  const qtyNum = parseInt(qtyPerPortion, 10)
  if (isNaN(qtyNum) || qtyNum < 1) {
    return { error: 'Takaran per porsi harus angka lebih dari nol' }
  }
  if (!['gram', 'ml', 'pcs', 'ekor'].includes(unit)) {
    return { error: 'Satuan tidak valid' }
  }

  const supabase = await createClient()

  // Pastikan produk milik toko ini.
  const { data: product } = await supabase
    .from('products')
    .select('id, stock_mode')
    .eq('id', productId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (!product) return { error: 'Produk tidak ditemukan atau bukan milik Anda' }

  // Pastikan bahan baku milik toko ini.
  const { data: ingredient } = await supabase
    .from('ingredients')
    .select('id')
    .eq('id', ingredientId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (!ingredient) return { error: 'Bahan baku tidak ditemukan atau bukan milik Anda' }

  // Simpan resep.
  const { error } = await supabase
    .from('product_recipes')
    .insert({
      store_id: store.id,
      product_id: productId,
      ingredient_id: ingredientId,
      qty_per_portion: qtyNum,
      unit,
    })

  if (error) {
    // 23505 = unique_violation pada product_recipes(product_id, ingredient_id)
    if (error.code === '23505') {
      return { error: 'Resep untuk bahan baku ini sudah ada pada produk ini' }
    }
    return { error: 'Gagal menambahkan resep' }
  }

  // Produk yang punya resep -> MODE RECIPE. Produk tanpa resep -> MODE DIRECT.
  const { data: recipes } = await supabase
    .from('product_recipes')
    .select('id')
    .eq('product_id', productId)
    .eq('store_id', store.id)

  const newMode = recipes && recipes.length > 0 ? 'RECIPE' : 'DIRECT'
  if (product.stock_mode !== newMode) {
    await supabase
      .from('products')
      .update({ stock_mode: newMode })
      .eq('id', productId)
      .eq('store_id', store.id)
  }

  revalidatePath('/dashboard/inventory/recipes')
  return { success: true }
}

export async function updateRecipe(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const recipeId = formData.get('recipeId')
  const qtyPerPortion = formData.get('qtyPerPortion')
  const unit = String(formData.get('unit') || 'pcs').trim()

  if (!recipeId) return { error: 'ID resep tidak valid' }
  const qtyNum = parseInt(qtyPerPortion, 10)
  if (isNaN(qtyNum) || qtyNum < 1) {
    return { error: 'Takaran per porsi harus angka lebih dari nol' }
  }
  if (!['gram', 'ml', 'pcs', 'ekor'].includes(unit)) {
    return { error: 'Satuan tidak valid' }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('product_recipes')
    .update({ qty_per_portion: qtyNum, unit })
    .eq('id', recipeId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal mengubah resep' }
  revalidatePath('/dashboard/inventory/recipes')
  return { success: true }
}

export async function deleteRecipe(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const recipeId = formData.get('recipeId')
  const productId = formData.get('productId')

  if (!recipeId) return { error: 'ID resep tidak valid' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('product_recipes')
    .delete()
    .eq('id', recipeId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal menghapus resep' }

  // Jika produk tidak punya resep lagi, kembali ke MODE DIRECT.
  if (productId) {
    const { data: recipes } = await supabase
      .from('product_recipes')
      .select('id')
      .eq('product_id', productId)
      .eq('store_id', store.id)

    const newMode = recipes && recipes.length > 0 ? 'RECIPE' : 'DIRECT'
    await supabase
      .from('products')
      .update({ stock_mode: newMode })
      .eq('id', productId)
      .eq('store_id', store.id)
  }

  revalidatePath('/dashboard/inventory/recipes')
  return { success: true }
}
