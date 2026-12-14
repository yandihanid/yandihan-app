'use server'

// Data Access Layer untuk resep / BOM produk.
// Semua action lewat lib/dal.js agar pemeriksaan kepemilikan toko tidak pernah
// lupa dipasang.

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireInventoryAccess } from '@/lib/dal'

export async function addRecipe(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const productId = formData.get('productId')
  if (!productId) return { error: 'Produk wajib dipilih' }

  // Form baru mengirim `items` berupa JSON array supaya satu produk bisa
  // langsung diberi banyak bahan baku. Fallback field tunggal dipertahankan
  // untuk klien lama yang masih terbuka saat deploy.
  let rawItems
  const itemsJson = formData.get('items')

  if (itemsJson != null && String(itemsJson).trim() !== '') {
    try {
      rawItems = JSON.parse(String(itemsJson))
    } catch {
      return { error: 'Data resep tidak valid' }
    }
  } else {
    rawItems = [
      {
        ingredientId: formData.get('ingredientId'),
        qty: formData.get('qtyPerPortion'),
      },
    ]
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'Tambahkan minimal satu bahan baku' }
  }
  if (rawItems.length > 50) {
    return { error: 'Maksimal 50 bahan baku per produk' }
  }

  const parsed = []
  const seen = new Set()

  for (let index = 0; index < rawItems.length; index += 1) {
    const item = rawItems[index]
    const ingredientId = String(item?.ingredientId || '').trim()

    if (!ingredientId) {
      return { error: `Bahan baku baris ${index + 1} belum dipilih` }
    }
    if (seen.has(ingredientId)) {
      return { error: 'Bahan baku yang sama dipilih lebih dari sekali' }
    }
    seen.add(ingredientId)

    const qty = Number(item?.qty)
    if (!Number.isFinite(qty) || qty <= 0) {
      return { error: `Takaran baris ${index + 1} harus lebih dari nol` }
    }
    if (qty > 1000000000) {
      return { error: `Takaran baris ${index + 1} terlalu besar` }
    }

    parsed.push({ ingredientId, qty })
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

  // Ambil semua bahan baku sekaligus, sekaligus validasi kepemilikan toko.
  const ingredientIds = parsed.map((item) => item.ingredientId)
  const { data: ingredientRows, error: ingredientError } = await supabase
    .from('ingredients')
    .select('id, name, unit')
    .eq('store_id', store.id)
    .in('id', ingredientIds)

  if (ingredientError) return { error: 'Gagal membaca bahan baku' }

  const ingredientById = new Map((ingredientRows || []).map((row) => [row.id, row]))
  const missing = ingredientIds.filter((id) => !ingredientById.has(id))
  if (missing.length > 0) {
    return { error: 'Ada bahan baku yang tidak ditemukan atau bukan milik Anda' }
  }

  // Cegah bentrok dengan resep yang sudah ada pada produk ini.
  const { data: existing, error: existingError } = await supabase
    .from('product_recipes')
    .select('ingredient_id')
    .eq('product_id', productId)
    .eq('store_id', store.id)

  if (existingError) return { error: 'Gagal membaca resep yang sudah ada' }

  const existingIds = new Set((existing || []).map((row) => row.ingredient_id))
  const conflicts = parsed
    .filter((item) => existingIds.has(item.ingredientId))
    .map((item) => ingredientById.get(item.ingredientId)?.name || item.ingredientId)

  if (conflicts.length > 0) {
    return {
      error: `Bahan berikut sudah ada di resep produk ini: ${conflicts.join(', ')}`,
    }
  }

  // Satuan resep mengikuti satuan bahan baku agar takaran tidak tertukar.
  const rows = parsed.map((item) => ({
    store_id: store.id,
    product_id: productId,
    ingredient_id: item.ingredientId,
    qty_per_portion: item.qty,
    unit: ingredientById.get(item.ingredientId)?.unit || 'pcs',
  }))

  const { error } = await supabase.from('product_recipes').insert(rows)

  if (error) {
    // 23505 = unique_violation pada product_recipes(product_id, ingredient_id)
    if (error.code === '23505') {
      return { error: 'Ada bahan baku yang sudah terdaftar pada produk ini' }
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
  revalidatePath('/dashboard/inventory')
  revalidatePath('/dashboard/produk')
  return { success: true, count: rows.length }
}

export async function updateRecipe(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const recipeId = formData.get('recipeId')
  const qtyPerPortion = formData.get('qtyPerPortion')
  const unit = String(formData.get('unit') || 'pcs').trim()

  if (!recipeId) return { error: 'ID resep tidak valid' }
  const qtyNum = Number(qtyPerPortion)
  if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
    return { error: 'Takaran per porsi harus angka lebih dari nol' }
  }
  if (qtyNum > 1000000000) {
    return { error: 'Takaran per porsi terlalu besar' }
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
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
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
