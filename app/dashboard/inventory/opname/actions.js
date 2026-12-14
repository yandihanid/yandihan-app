'use server'

// Server actions untuk alur Stok Opname (state machine).
// Operasi yang butuh service_role (bypass RLS untuk RPC approval) dipanggil
// lewat createServiceClient. Operasi biasa (buat/mulai/hitung sesi) pakai
// createClient + RLS owner.

import { createClient } from '@/utils/supabase/server'
import { createServiceClient } from '@/utils/supabase/service'
import { revalidatePath } from 'next/cache'
import { requireInventoryAccess } from '@/lib/dal'
import { auditLog } from '@/lib/audit'

const STATUSES = ['DRAFT', 'IN_PROGRESS', 'IN_REVIEW', 'APPROVED', 'CANCELLED']

export async function createOpnameSession(formData) {
  const { store, user, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const notes = String(formData.get('notes') || '').trim().slice(0, 500)

  const supabase = await createClient()
  const { data: created, error } = await supabase
    .from('stock_opnames')
    .insert({
      store_id: store.id,
      status: 'DRAFT',
      created_by: user?.id ?? null,
      notes: notes || null,
    })
    .select('id, status, created_at')
    .maybeSingle()

  if (error) return { error: 'Gagal membuat sesi opname' }
  revalidatePath('/dashboard/inventory/opname')
  return { success: true, id: created?.id ?? null }
}

export async function startOpnameSession(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const opnameId = formData.get('opnameId')
  if (!opnameId) return { error: 'ID sesi opname tidak valid' }

  const supabase = await createClient()

  // 1. Validasi sesi: harus DRAFT dan milik toko ini.
  const { data: opname } = await supabase
    .from('stock_opnames')
    .select('id, status')
    .eq('id', opnameId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (!opname) return { error: 'Sesi opname tidak ditemukan' }
  if (opname.status !== 'DRAFT') {
    return { error: 'Hanya sesi dengan status DRAFT yang dapat dimulai' }
  }

  // 2. Snapshot stok bahan baku saat ini ke stock_opname_items (system_qty).
  const { data: ingredients } = await supabase
    .from('ingredients')
    .select('id, current_qty')
    .eq('store_id', store.id)

  if (!ingredients || ingredients.length === 0) {
    return { error: 'Belum ada bahan baku. Tambahkan bahan dulu di halaman Bahan Baku.' }
  }

  const items = ingredients.map((ing) => ({
    opname_id: opnameId,
    ingredient_id: ing.id,
    system_qty: Number(ing.current_qty ?? 0),
    physical_qty: 0,
    waste_qty: 0,
  }))

  const { error: insertError } = await supabase
    .from('stock_opname_items')
    .insert(items)

  if (insertError) return { error: 'Gagal membuat snapshot stok' }

  // 3. Ubah status ke IN_PROGRESS, catat started_at.
  const { error: updateError } = await supabase
    .from('stock_opnames')
    .update({ status: 'IN_PROGRESS', started_at: new Date().toISOString() })
    .eq('id', opnameId)
    .eq('store_id', store.id)
    .eq('status', 'DRAFT')

  if (updateError) {
    // Bersihkan snapshot supaya sesi bisa dimulai ulang (bukan gagal karena
    // unique index opname_id + ingredient_id pada percobaan berikutnya).
    await supabase
      .from('stock_opname_items')
      .delete()
      .eq('opname_id', opnameId)
    return { error: 'Gagal memulai sesi opname' }
  }

  revalidatePath('/dashboard/inventory/opname')
  return { success: true }
}

export async function countOpnameItems(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const opnameId = formData.get('opnameId')
  if (!opnameId) return { error: 'ID sesi opname tidak valid' }

  const supabase = await createClient()

  // Validasi sesi: harus IN_PROGRESS.
  const { data: opname } = await supabase
    .from('stock_opnames')
    .select('id, status')
    .eq('id', opnameId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (!opname) return { error: 'Sesi opname tidak ditemukan' }
  if (opname.status !== 'IN_PROGRESS') {
    return { error: 'Hanya sesi dengan status IN_PROGRESS yang dapat dihitung' }
  }

  // Ambil item opname untuk validasi.
  const { data: items } = await supabase
    .from('stock_opname_items')
    .select('id, ingredient_id, system_qty')
    .eq('opname_id', opnameId)

  if (!items || items.length === 0) {
    return { error: 'Tidak ada item opname untuk dihitung' }
  }

  // Proses setiap item: physical_qty, waste_qty, reason_code.
  const ingredientIds = items.map((i) => i.ingredient_id)
  const errors = []

  for (const item of items) {
    const physicalQty = parseInt(formData.get(`physical_${item.id}`), 10)
    const wasteQty = parseInt(formData.get(`waste_${item.id}`), 10)
    const reasonCode = String(formData.get(`reason_${item.id}`) || '').trim()
    const notes = String(formData.get(`notes_${item.id}`) || '').trim().slice(0, 500)

    if (isNaN(physicalQty) || physicalQty < 0) {
      errors.push(`physical_qty untuk item ${item.id} tidak valid`)
      continue
    }
    if (isNaN(wasteQty) || wasteQty < 0) {
      errors.push(`waste_qty untuk item ${item.id} tidak valid`)
      continue
    }

    // Jika ada selisih (variance != 0), reason_code wajib diisi.
    const variance = physicalQty - Number(item.system_qty)
    if (variance !== 0 && !reasonCode) {
      errors.push(`reason_code wajib diisi untuk ${item.ingredient_id} (ada selisih stok)`)
      continue
    }

    const { error: updateError } = await supabase
      .from('stock_opname_items')
      .update({
        physical_qty: physicalQty,
        waste_qty: wasteQty,
        reason_code: reasonCode || null,
        notes: notes || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', item.id)
      .eq('opname_id', opnameId)

    if (updateError) {
      errors.push(`Gagal memperbarui item ${item.id}`)
    }
  }

  if (errors.length > 0) {
    return { error: errors.join('; ') }
  }

  // Pindah ke IN_REVIEW.
  const { error: statusError } = await supabase
    .from('stock_opnames')
    .update({ status: 'IN_REVIEW', submitted_at: new Date().toISOString() })
    .eq('id', opnameId)
    .eq('store_id', store.id)
    .eq('status', 'IN_PROGRESS')

  if (statusError) return { error: 'Gagal mengirim ke review' }

  revalidatePath('/dashboard/inventory/opname')
  return { success: true }
}

export async function cancelOpnameSession(formData) {
  const { store, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const opnameId = formData.get('opnameId')
  if (!opnameId) return { error: 'ID sesi opname tidak valid' }

  const supabase = await createClient()

  const { data: opname } = await supabase
    .from('stock_opnames')
    .select('id, status')
    .eq('id', opnameId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (!opname) return { error: 'Sesi opname tidak ditemukan' }
  if (opname.status === 'APPROVED') {
    return { error: 'Sesi yang sudah diapprove tidak dapat dibatalkan' }
  }
  if (opname.status === 'CANCELLED') {
    return { error: 'Sesi sudah dibatalkan' }
  }

  const { error } = await supabase
    .from('stock_opnames')
    .update({ status: 'CANCELLED' })
    .eq('id', opnameId)
    .eq('store_id', store.id)

  if (error) return { error: 'Gagal membatalkan sesi' }
  revalidatePath('/dashboard/inventory/opname')
  return { success: true }
}

export async function approveOpnameSession(formData) {
  const { store, user, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const opnameId = formData.get('opnameId')
  if (!opnameId) return { error: 'ID sesi opname tidak valid' }

  // Pemanggil RPC approve_stock_opname lewat service_role (atomic + bypass RLS
  // untuk penulisan stock_ledger/ingredients).
  const service = createServiceClient()

  // Verifikasi dulu lewat client biasa (RLS) agar pesan error ramah.
  const { data: opname } = await (await createClient())
    .from('stock_opnames')
    .select('id, status')
    .eq('id', opnameId)
    .eq('store_id', store.id)
    .maybeSingle()

  if (!opname) return { error: 'Sesi opname tidak ditemukan' }
  if (opname.status !== 'IN_REVIEW') {
    return { error: 'Hanya sesi dengan status IN_REVIEW yang dapat diapprove' }
  }

  // approved_by diambil dari user pemilik sesi yang sudah diverifikasi
  // requireInventoryAccess. service.auth.getUser() TIDAK membawa sesi login
  // (service client memakai service role key), jadi selalu mengembalikan null.
  const approvedBy = user?.id ?? null

  const { data: result, error: rpcError } = await service.rpc('approve_stock_opname', {
    p_opname_id: opnameId,
    p_approved_by: approvedBy,
  })

  if (rpcError) return { error: 'Gagal approve sesi opname' }
  if (!result || result.ok !== true) {
    return { error: result?.detail || 'Gagal approve sesi opname' }
  }

  await auditLog({
    storeId: store.id,
    userId: user?.id ?? null,
    action: 'approve_stock_opname',
    targetType: 'store',
    targetId: opnameId,
    details: { status: 'APPROVED' },
  })

  revalidatePath('/dashboard/inventory/opname')
  return { success: true }
}

export async function getOpnameDetail(opnameId) {
  const supabase = await createClient()
  // Ambil store_id dari sesi opname itu sendiri (tidak perlu storeId dari caller).
  const { data: opname } = await supabase
    .from('stock_opnames')
    .select('id, store_id, status, created_at, started_at, submitted_at, approved_at, notes')
    .eq('id', opnameId)
    .maybeSingle()

  if (!opname) {
    return { opname: null, items: [], ingredients: [], opnameError: 'Sesi opname tidak ditemukan' }
  }

  const storeId = opname.store_id

  const [itemsRes, ingredientsRes] = await Promise.all([
    supabase
      .from('stock_opname_items')
      .select('id, ingredient_id, system_qty, physical_qty, waste_qty, variance_qty, reason_code, notes, created_at, updated_at')
      .eq('opname_id', opnameId)
      .order('created_at', { ascending: true }),
    supabase
      .from('ingredients')
      .select('id, name, unit')
      .eq('store_id', storeId)
      .order('name', { ascending: true }),
  ])

  return {
    opname,
    opnameError: null,
    items: itemsRes.data || [],
    itemsError: itemsRes.error,
    ingredients: ingredientsRes.data || [],
    ingredientsError: ingredientsRes.error,
  }
}

export async function listOpnameSessions(storeId) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('stock_opnames')
    .select('id, status, created_at, started_at, submitted_at, approved_at, notes')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
  return { sessions: data || [], error }
}
