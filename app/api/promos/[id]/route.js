import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { requireStoreOwnership, requireUser } from '@/lib/dal'
import { checkRateLimit, tooManyRequests } from '@/lib/rateLimit'
import {
  normalizePromoProductIds,
  parsePromoActive,
  parsePromoDate,
  parsePromoDescription,
  parsePromoName,
  parsePromoUsageLimit,
  parsePromoValue,
  validatePromoType,
  validatePromoWindow,
} from '@/lib/promo'

const NO_STORE = { 'cache-control': 'private, no-store' }

export async function GET(req, { params }) {
  const { user, error: authErr } = await requireUser()
  if (authErr) return NextResponse.json({ error: authErr }, { status: 401, headers: NO_STORE })

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID promo tidak valid' }, { status: 400, headers: NO_STORE })

  const supabase = await createClient()
  const { data: promo } = await supabase
    .from('promos')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (!promo) return NextResponse.json({ error: 'Promo tidak ditemukan' }, { status: 404, headers: NO_STORE })

  // Cek kepemilikan
  const { store, error: ownErr } = await requireStoreOwnership(promo.store_id)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  return NextResponse.json({ promo }, { headers: NO_STORE })
}

export async function PATCH(req, { params }) {
  const { user, error: authErr } = await requireUser()
  if (authErr) return NextResponse.json({ error: authErr }, { status: 401, headers: NO_STORE })

  const rate = await checkRateLimit(`promo:update:${user.id}`, { limit: 30, windowSeconds: 300 })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID promo tidak valid' }, { status: 400, headers: NO_STORE })

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const supabase = await createClient()
  const { data: existingPromo } = await supabase
    .from('promos')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (!existingPromo) return NextResponse.json({ error: 'Promo tidak ditemukan' }, { status: 404, headers: NO_STORE })

  const { store, error: ownErr } = await requireStoreOwnership(existingPromo.store_id)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const { name, description, type, value, product_ids, usage_limit_per_phone, starts_at, ends_at, is_active } = body || {}

  const updates = {}

  if (name !== undefined) {
    const nameCheck = parsePromoName(name)
    if (nameCheck.error) return NextResponse.json({ error: nameCheck.error }, { status: 400, headers: NO_STORE })
    updates.name = nameCheck.value
  }

  const descriptionCheck = parsePromoDescription(description)
  if (descriptionCheck.error) return NextResponse.json({ error: descriptionCheck.error }, { status: 400, headers: NO_STORE })
  if (descriptionCheck.provided) updates.description = descriptionCheck.value

  // Tipe dan nilai divalidasi sebagai SATU pasangan. Dulu `type` yang dikirim
  // tanpa `value` tidak divalidasi terhadap nilai lama, sehingga promo
  // fixed_price bernilai 50000 bisa berubah menjadi percent_discount 50000%.
  if (type !== undefined) {
    const typeError = validatePromoType(type)
    if (typeError) return NextResponse.json({ error: typeError }, { status: 400, headers: NO_STORE })
    updates.type = type
  }
  const nextType = type !== undefined ? type : existingPromo.type

  if (value !== undefined) {
    const valueCheck = parsePromoValue(nextType, value)
    if (valueCheck.error) return NextResponse.json({ error: valueCheck.error }, { status: 400, headers: NO_STORE })
    updates.value = valueCheck.value
  } else if (type !== undefined) {
    const existingValueCheck = parsePromoValue(nextType, existingPromo.value)
    if (existingValueCheck.error) {
      return NextResponse.json(
        { error: 'Nilai promo lama tidak cocok dengan tipe baru. Isi nilai promo baru juga.' },
        { status: 400, headers: NO_STORE }
      )
    }
  }

  if (product_ids !== undefined) {
    const productsCheck = normalizePromoProductIds(product_ids)
    if (productsCheck.error) return NextResponse.json({ error: productsCheck.error }, { status: 400, headers: NO_STORE })

    const { data: products, error: prodErr } = await supabase
      .from('products')
      .select('id')
      .eq('store_id', store.id)
      .in('id', productsCheck.ids)

    if (prodErr || !products || products.length !== productsCheck.ids.length) {
      return NextResponse.json({ error: 'Beberapa produk tidak valid atau bukan milik toko ini' }, { status: 400, headers: NO_STORE })
    }
    updates.product_ids = productsCheck.ids
  }

  const usageCheck = parsePromoUsageLimit(usage_limit_per_phone)
  if (usageCheck.error) return NextResponse.json({ error: usageCheck.error }, { status: 400, headers: NO_STORE })
  if (usageCheck.provided) updates.usage_limit_per_phone = usageCheck.value

  const startsCheck = parsePromoDate(starts_at, 'Tanggal mulai')
  if (startsCheck.error) return NextResponse.json({ error: startsCheck.error }, { status: 400, headers: NO_STORE })
  const endsCheck = parsePromoDate(ends_at, 'Tanggal berakhir')
  if (endsCheck.error) return NextResponse.json({ error: endsCheck.error }, { status: 400, headers: NO_STORE })

  const nextStarts = startsCheck.provided ? startsCheck.iso : existingPromo.starts_at
  const nextEnds = endsCheck.provided ? endsCheck.iso : existingPromo.ends_at
  const windowError = validatePromoWindow(nextStarts, nextEnds)
  if (windowError) return NextResponse.json({ error: windowError }, { status: 400, headers: NO_STORE })

  if (startsCheck.provided) updates.starts_at = startsCheck.iso
  if (endsCheck.provided) updates.ends_at = endsCheck.iso

  const activeCheck = parsePromoActive(is_active)
  if (activeCheck.error) return NextResponse.json({ error: activeCheck.error }, { status: 400, headers: NO_STORE })
  if (activeCheck.provided) updates.is_active = activeCheck.value

  updates.updated_at = new Date().toISOString()

  const { data: promo, error } = await supabase
    .from('promos')
    .update(updates)
    .eq('id', id)
    .eq('store_id', store.id)
    .select()
    .maybeSingle()

  if (error) {
    console.error('Gagal update promo', { code: error.code, message: error.message })
    return NextResponse.json({ error: 'Gagal mengupdate promo' }, { status: 500, headers: NO_STORE })
  }

  if (!promo) return NextResponse.json({ error: 'Promo tidak ditemukan' }, { status: 404, headers: NO_STORE })

  return NextResponse.json({ promo }, { headers: NO_STORE })
}

export async function DELETE(req, { params }) {
  const { user, error: authErr } = await requireUser()
  if (authErr) return NextResponse.json({ error: authErr }, { status: 401, headers: NO_STORE })

  const rate = await checkRateLimit(`promo:delete:${user.id}`, { limit: 20, windowSeconds: 300 })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID promo tidak valid' }, { status: 400, headers: NO_STORE })

  const supabase = await createClient()
  const { data: existingPromo } = await supabase
    .from('promos')
    .select('store_id')
    .eq('id', id)
    .maybeSingle()

  if (!existingPromo) return NextResponse.json({ error: 'Promo tidak ditemukan' }, { status: 404, headers: NO_STORE })

  const { store, error: ownErr } = await requireStoreOwnership(existingPromo.store_id)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const { error } = await supabase
    .from('promos')
    .delete()
    .eq('id', id)
    .eq('store_id', store.id)

  if (error) {
    console.error('Gagal hapus promo', { code: error.code, message: error.message })
    return NextResponse.json({ error: 'Gagal menghapus promo' }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json({ success: true }, { headers: NO_STORE })
}