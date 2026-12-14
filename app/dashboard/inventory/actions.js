'use server'

// Data Access Layer untuk inventory bahan baku.
// Semua action lewat lib/dal.js agar pemeriksaan kepemilikan toko tidak pernah
// lupa dipasang (mirip app/dashboard/produk/actions.js).

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireInventoryAccess } from '@/lib/dal'

export async function addIngredient(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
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

  // Catat stok awal supaya kartu stok lengkap sejak bahan dibuat.
  if (created?.id && currentQtyNum > 0) {
    await supabase.from('stock_ledgers').insert({
      store_id: store.id,
      ingredient_id: created.id,
      ref_type: 'manual',
      ref_id: null,
      type: 'PURCHASE',
      qty_change: currentQtyNum,
      qty_before: 0,
      qty_after: currentQtyNum,
      reason_code: 'INITIAL',
      notes: `Stok awal "${name}"`,
    })
  }

  revalidatePath('/dashboard/inventory')
  return { success: true, id: created?.id ?? null }
}

export async function updateIngredient(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const ingredientId = formData.get('ingredientId')
  if (!ingredientId) return { error: 'ID bahan baku tidak valid' }

  const supabase = await createClient()

  // Baca nilai lama dulu: form edit saat ini hanya mengirim `name`, jadi
  // kolom lain harus dipertahankan (bukan di-parse dari null lalu gagal).
  const { data: current, error: readError } = await supabase
    .from('ingredients')
    .select('id, name, unit, current_qty, min_qty')
    .eq('id', ingredientId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (readError) return { error: 'Gagal membaca bahan baku' }
  if (!current) return { error: 'Bahan baku tidak ditemukan' }

  const name = String(formData.get('name') ?? current.name ?? '').trim()
  if (!name) return { error: 'Nama bahan baku wajib diisi' }
  if (name.length > 120) {
    return { error: 'Nama bahan baku terlalu panjang (maks 120 karakter)' }
  }

  const unitRaw = formData.get('unit')
  const unit = unitRaw == null ? current.unit : String(unitRaw).trim()
  if (!['gram', 'ml', 'pcs', 'ekor'].includes(unit)) {
    return { error: 'Satuan tidak valid' }
  }

  const currentQtyRaw = formData.get('currentQty')
  const minQtyRaw = formData.get('minQty')
  const currentQtyNum =
    currentQtyRaw == null ? Number(current.current_qty ?? 0) : parseInt(currentQtyRaw, 10)
  const minQtyNum =
    minQtyRaw == null ? Number(current.min_qty ?? 0) : parseInt(minQtyRaw, 10)

  if (isNaN(currentQtyNum) || currentQtyNum < 0) {
    return { error: 'Stok saat ini harus angka nol atau lebih' }
  }
  if (isNaN(minQtyNum) || minQtyNum < 0) {
    return { error: 'Stok minimum harus angka nol atau lebih' }
  }

  const { error } = await supabase
    .from('ingredients')
    .update({
      name,
      unit,
      current_qty: currentQtyNum,
      min_qty: minQtyNum,
      updated_at: new Date().toISOString(),
    })
    .eq('id', ingredientId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal mengubah bahan baku' }
  revalidatePath('/dashboard/inventory')
  return { success: true }
}

export async function deleteIngredient(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const ingredientId = formData.get('ingredientId')
  if (!ingredientId) return { error: 'ID bahan baku tidak valid' }

  const supabase = await createClient()

  // Produk yang memakai bahan ini perlu dihitung ulang mode stoknya setelah
  // baris resepnya ikut terhapus lewat cascade.
  const { data: affected } = await supabase
    .from('product_recipes')
    .select('product_id')
    .eq('ingredient_id', ingredientId)
    .eq('store_id', store.id)

  const affectedProductIds = [
    ...new Set((affected || []).map((row) => row.product_id)),
  ]

  const { error } = await supabase
    .from('ingredients')
    .delete()
    .eq('id', ingredientId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal menghapus bahan baku' }

  // Sinkronkan stock_mode: produk yang resepnya habis kembali ke DIRECT.
  for (const productId of affectedProductIds) {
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

  revalidatePath('/dashboard/inventory')
  revalidatePath('/dashboard/inventory/recipes')
  return { success: true }
}

export async function adjustIngredientStock(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const ingredientId = formData.get('ingredientId')
  const newQty = formData.get('newQty')

  if (!ingredientId) return { error: 'ID bahan baku tidak valid' }
  const newQtyNum = parseInt(newQty, 10)
  if (isNaN(newQtyNum) || newQtyNum < 0) {
    return { error: 'Stok baru harus angka nol atau lebih' }
  }

  const supabase = await createClient()

  // Baca stok sebelum diubah supaya ledger mencatat qty_before/qty_after dengan
  // benar (schema stock_ledgers.qty_before NOT NULL, jadi tidak boleh null).
  const { data: before, error: beforeError } = await supabase
    .from('ingredients')
    .select('id, name, current_qty')
    .eq('id', ingredientId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (beforeError) return { error: 'Gagal membaca stok bahan baku' }
  if (!before) return { error: 'Bahan baku tidak ditemukan' }

  const qtyBefore = Number(before.current_qty ?? 0)
  const qtyChange = newQtyNum - qtyBefore

  const { error } = await supabase
    .from('ingredients')
    .update({ current_qty: newQtyNum, updated_at: new Date().toISOString() })
    .eq('id', ingredientId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal mengubah stok' }

  // Stok tidak berubah -> tidak perlu menulis mutasi kosong.
  if (qtyChange !== 0) {
    const { error: ledgerError } = await supabase
      .from('stock_ledgers')
      .insert({
        store_id: store.id,
        ingredient_id: ingredientId,
        ref_type: 'manual',
        ref_id: null,
        // Naik = pembelian/koreksi masuk, turun = penyusutan/barang keluar.
        type: qtyChange > 0 ? 'PURCHASE' : 'WASTE',
        qty_change: qtyChange,
        qty_before: qtyBefore,
        qty_after: newQtyNum,
        reason_code: 'MANUAL',
        notes: `Penyesuaian stok manual untuk "${before.name}"`,
      })

    if (ledgerError) {
      // Stok sudah ter-update; jangan sampai UI mengira gagal total.
      return {
        success: true,
        warning: 'Stok berhasil diubah, tetapi mutasi stok gagal dicatat.',
      }
    }
  }

  revalidatePath('/dashboard/inventory')
  revalidatePath('/dashboard/inventory/ledger')
  return { success: true }
}
