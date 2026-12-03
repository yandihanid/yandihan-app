'use server'

// Data Access Layer untuk inventory bahan baku.
// Semua action lewat lib/dal.js agar pemeriksaan kepemilikan toko tidak pernah
// lupa dipasang (mirip app/dashboard/produk/actions.js).

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireStoreOwnership } from '@/lib/dal'

export async function addIngredient(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const name = String(formData.get('name') || '').trim()
  const unit = String(formData.get('unit') || 'pcs').trim()
  const currentQty = formData.get('currentQty')
  const minQty = formData.get('minQty')

  if (!name) return { error: 'Nama bahan baku wajib diisi' }
  if (name.length > 120) return { error: 'Nama bahan baku terlalu panjang (maks 120 karakter)' }
  if (!['gram', 'ml', 'pcs', 'ekor'].includes(unit)) {
    return { error: 'Satuan tidak valid' }
  }
  const currentQtyNum = parseInt(currentQty, 10)
  const minQtyNum = parseInt(minQty, 10)
  if (isNaN(currentQtyNum) || currentQtyNum < 0) {
    return { error: 'Stok saat ini harus angka nol atau lebih' }
  }
  if (isNaN(minQtyNum) || minQtyNum < 0) {
    return { error: 'Stok minimum harus angka nol atau lebih' }
  }

  const supabase = await createClient()
  const { data: created, error } = await supabase
    .from('ingredients')
    .insert({
      store_id: store.id,
      name,
      unit,
      current_qty: currentQtyNum,
      min_qty: minQtyNum,
    })
    .select('id')
    .maybeSingle()

  if (error) return { error: 'Gagal menambahkan bahan baku' }
  revalidatePath('/dashboard/inventory')
  return { success: true, id: created?.id ?? null }
}

export async function updateIngredient(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const ingredientId = formData.get('ingredientId')
  const name = String(formData.get('name') || '').trim()
  const unit = String(formData.get('unit') || 'pcs').trim()
  const currentQty = formData.get('currentQty')
  const minQty = formData.get('minQty')

  if (!ingredientId) return { error: 'ID bahan baku tidak valid' }
  if (!name) return { error: 'Nama bahan baku wajib diisi' }
  if (!['gram', 'ml', 'pcs', 'ekor'].includes(unit)) {
    return { error: 'Satuan tidak valid' }
  }
  const currentQtyNum = parseInt(currentQty, 10)
  const minQtyNum = parseInt(minQty, 10)
  if (isNaN(currentQtyNum) || currentQtyNum < 0) {
    return { error: 'Stok saat ini harus angka nol atau lebih' }
  }
  if (isNaN(minQtyNum) || minQtyNum < 0) {
    return { error: 'Stok minimum harus angka nol atau lebih' }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('ingredients')
    .update({ name, unit, current_qty: currentQtyNum, min_qty: minQtyNum })
    .eq('id', ingredientId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal mengubah bahan baku' }
  revalidatePath('/dashboard/inventory')
  return { success: true }
}

export async function deleteIngredient(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const ingredientId = formData.get('ingredientId')
  if (!ingredientId) return { error: 'ID bahan baku tidak valid' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('ingredients')
    .delete()
    .eq('id', ingredientId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal menghapus bahan baku' }
  revalidatePath('/dashboard/inventory')
  return { success: true }
}

export async function adjustIngredientStock(formData) {
  const { store, error: ownErr } = await requireStoreOwnership(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const ingredientId = formData.get('ingredientId')
  const newQty = formData.get('newQty')

  if (!ingredientId) return { error: 'ID bahan baku tidak valid' }
  const newQtyNum = parseInt(newQty, 10)
  if (isNaN(newQtyNum) || newQtyNum < 0) {
    return { error: 'Stok baru harus angka nol atau lebih' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ingredients')
    .update({ current_qty: newQtyNum })
    .eq('id', ingredientId)
    .eq('store_id', store.id)
    .select('id, name')
    .maybeSingle()

  if (error) return { error: 'Gagal mengubah stok' }
  if (!data) return { error: 'Bahan baku tidak ditemukan' }

  // Tulis mutasi manual ke stock_ledger (PURCHASE jika naik, WASTE jika turun
  // dibanding sebelumnya tidak diketahui di sini, jadi pakai PURCHASE sebagai
  // kategori umum untuk penyesuaian manual).
  const { error: ledgerError } = await supabase
    .from('stock_ledgers')
    .insert({
      store_id: store.id,
      ingredient_id: ingredientId,
      ref_type: 'manual',
      ref_id: null,
      type: 'PURCHASE',
      qty_change: 0,
      qty_before: null,
      qty_after: newQtyNum,
      reason_code: null,
      notes: `Penyesuaian stok manual untuk "${data.name}"`,
    })

  if (ledgerError) return { error: 'Stok berhasil diubah, tapi mutasi tidak tercatat' }

  revalidatePath('/dashboard/inventory')
  return { success: true }
}
