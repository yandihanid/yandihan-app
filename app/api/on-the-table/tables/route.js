import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership } from '@/lib/dal'

const NO_STORE = { 'cache-control': 'private, no-store' }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req) {
  const url = new URL(req.url)
  const storeId = url.searchParams.get('storeId')
  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('store_tables')
    .select('id, store_id, table_number, label, note, created_at')
    .eq('store_id', store.id)
    .order('table_number', { ascending: true })

  if (error) return NextResponse.json({ error: 'Gagal memuat meja' }, { status: 500, headers: NO_STORE })
  return NextResponse.json(data || [], { headers: NO_STORE })
}

export async function POST(req) {
  let body
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }
  const { storeId, tableNumber, label, note } = body || {}
  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const n = Number.parseInt(tableNumber, 10)
  if (!Number.isFinite(n) || n < 1) {
    return NextResponse.json({ error: 'Nomor meja tidak valid' }, { status: 400, headers: NO_STORE })
  }

  // Batas yang sama dengan form edit, supaya label/catatan dari POST tidak
  // menyimpan teks yang jauh lebih panjang daripada yang bisa diubah lagi.
  const cleanLabel = typeof label === 'string' ? label.trim().slice(0, 80) : ''
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 120) : ''

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('store_tables')
    .insert({
      store_id: store.id,
      table_number: n,
      label: cleanLabel || null,
      note: cleanNote || null,
    })
    .select('id, store_id, table_number, label, note, created_at')
    .single()

  if (error) {
    // 23505 = unique_violation pada (store_id, table_number).
    if (error.code === '23505') {
      return NextResponse.json(
        { error: `Meja ${n} sudah terdaftar.` },
        { status: 409, headers: NO_STORE }
      )
    }
    return NextResponse.json({ error: 'Gagal menyimpan meja' }, { status: 500, headers: NO_STORE })
  }
  return NextResponse.json(data, { headers: NO_STORE })
}

export async function PUT(req) {
  let body
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }
  const { storeId, id, label, note } = body || {}
  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })
  if (!id || !UUID_RE.test(String(id))) {
    return NextResponse.json({ error: 'ID meja tidak valid' }, { status: 400, headers: NO_STORE })
  }

  // Nomor meja sengaja tidak bisa diubah: QR yang sudah dicetak memakai nomor
  // itu, dan mengubahnya akan membuat semua QR lama menunjuk meja yang salah.
  const cleanLabel = typeof label === 'string' ? label.trim().slice(0, 80) : ''
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 120) : ''

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('store_tables')
    .update({ label: cleanLabel || null, note: cleanNote || null })
    .eq('id', id)
    .eq('store_id', store.id)
    .select('id, store_id, table_number, label, note, created_at')
    .maybeSingle()

  if (error) return NextResponse.json({ error: 'Gagal menyimpan perubahan meja' }, { status: 500, headers: NO_STORE })
  if (!data) return NextResponse.json({ error: 'Meja tidak ditemukan' }, { status: 404, headers: NO_STORE })
  return NextResponse.json(data, { headers: NO_STORE })
}

export async function DELETE(req) {
  let body
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }
  const { storeId, id } = body || {}
  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })
  if (!id || !UUID_RE.test(String(id))) {
    return NextResponse.json({ error: 'ID meja tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const supabase = await createClient()
  // .select() membuktikan ada baris yang benar-benar terhapus. Tanpa ini,
  // DELETE yang tidak mengenai apa pun tetap dijawab sukses.
  const { data, error } = await supabase
    .from('store_tables')
    .delete()
    .eq('id', id)
    .eq('store_id', store.id)
    .select('id')
    .maybeSingle()

  if (error) return NextResponse.json({ error: 'Gagal menghapus meja' }, { status: 500, headers: NO_STORE })
  if (!data) {
    return NextResponse.json({ error: 'Meja tidak ditemukan' }, { status: 404, headers: NO_STORE })
  }
  return NextResponse.json({ success: true }, { headers: NO_STORE })
}
