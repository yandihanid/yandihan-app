'use server'

// Server action untuk retur/void stok transaksi.
// Memanggil RPC restore_transaction_stock() (atomic, service_role).

import { createServiceClient } from '@/utils/supabase/service'
import { revalidatePath } from 'next/cache'
import { requireInventoryAccess } from '@/lib/dal'

export async function restoreTransactionStock(formData) {
  const { store, user, error: ownErr } = await requireInventoryAccess(formData.get('storeId'))
  if (ownErr) return { error: ownErr }

  const transactionId = formData.get('transactionId')
  const reason = String(formData.get('reason') || '').trim().slice(0, 100)
  const notes = String(formData.get('notes') || '').trim().slice(0, 500)

  if (!transactionId) return { error: 'ID transaksi wajib diisi' }

  const service = createServiceClient()

  // refunded_by diambil dari user pemilik sesi yang sudah diverifikasi.
  // service.auth.getUser() tidak membawa sesi login (service role key), jadi
  // selalu null.
  const refundedBy = user?.id ?? null

  const { data: result, error: rpcError } = await service.rpc('restore_transaction_stock', {
    p_store_id: store.id,
    p_transaction_id: transactionId,
    p_refunded_by: refundedBy,
    p_reason: reason || null,
    p_notes: notes || null,
  })

  if (rpcError) return { error: 'Gagal memproses retur stok' }
  if (!result || result.ok !== true) {
    return { error: result?.detail || 'Gagal memproses retur stok' }
  }

  revalidatePath('/dashboard/inventory/ledger')
  return { success: true }
}
