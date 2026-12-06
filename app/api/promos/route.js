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

export async function GET(req) {
  const { user, error: authErr } = await requireUser()
  if (authErr) return NextResponse.json({ error: authErr }, { status: 401, headers: NO_STORE })

  const url = new URL(req.url)
  const storeId = url.searchParams.get('storeId')
  if (!storeId) return NextResponse.json({ error: 'storeId diperlukan' }, { status: 400, headers: NO_STORE })

  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const supabase = await createClient()
  const { data: promos, error } = await supabase
    .from('promos')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: 'Gagal memuat promo' }, { status: 500, headers: NO_STORE })

  return NextResponse.json({ promos: promos || [] }, { headers: NO_STORE })
}

export async function POST(req) {
  const { user, error: authErr } = await requireUser()
  if (authErr) return NextResponse.json({ error: authErr }, { status: 401, headers: NO_STORE })

  const rate = await checkRateLimit(`promo:create:${user.id}`, { limit: 20, windowSeconds: 300 })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const {
    storeId,
    name,
    description,
    type,
    value,
    product_ids,
    usage_limit_per_phone,
    starts_at,
    ends_at,
    is_active,
  } = body || {}

  if (!storeId) return NextResponse.json({ error: 'storeId diperlukan' }, { status: 400, headers: NO_STORE })

  const nameCheck = parsePromoName(name)
  if (nameCheck.error) return NextResponse.json({ error: nameCheck.error }, { status: 400, headers: NO_STORE })

  const typeError = validatePromoType(type)
  if (typeError) return NextResponse.json({ error: typeError }, { status: 400, headers: NO_STORE })

  const valueCheck = parsePromoValue(type, value)
  if (valueCheck.error) return NextResponse.json({ error: valueCheck.error }, { status: 400, headers: NO_STORE })

  const productsCheck = normalizePromoProductIds(product_ids)
  if (productsCheck.error) return NextResponse.json({ error: productsCheck.error }, { status: 400, headers: NO_STORE })

  const descriptionCheck = parsePromoDescription(description)
  if (descriptionCheck.error) return NextResponse.json({ error: descriptionCheck.error }, { status: 400, headers: NO_STORE })

  const usageCheck = parsePromoUsageLimit(usage_limit_per_phone)
  if (usageCheck.error) return NextResponse.json({ error: usageCheck.error }, { status: 400, headers: NO_STORE })

  const startsCheck = parsePromoDate(starts_at, 'Tanggal mulai')
  if (startsCheck.error) return NextResponse.json({ error: startsCheck.error }, { status: 400, headers: NO_STORE })

  const endsCheck = parsePromoDate(ends_at, 'Tanggal berakhir')
  if (endsCheck.error) return NextResponse.json({ error: endsCheck.error }, { status: 400, headers: NO_STORE })

  const windowError = validatePromoWindow(startsCheck.iso, endsCheck.iso)
  if (windowError) return NextResponse.json({ error: windowError }, { status: 400, headers: NO_STORE })

  const activeCheck = parsePromoActive(is_active)
  if (activeCheck.error) return NextResponse.json({ error: activeCheck.error }, { status: 400, headers: NO_STORE })

  const { store, error: ownErr } = await requireStoreOwnership(storeId)
  if (ownErr) return NextResponse.json({ error: ownErr }, { status: 403, headers: NO_STORE })

  const supabase = await createClient()

  // Validasi produk milik toko. productsCheck.ids sudah bebas duplikat, jadi
  // jumlah baris yang kembali harus sama dengan jumlah ID yang diminta.
  const { data: products, error: prodErr } = await supabase
    .from('products')
    .select('id')
    .eq('store_id', store.id)
    .in('id', productsCheck.ids)

  if (prodErr || !products || products.length !== productsCheck.ids.length) {
    return NextResponse.json({ error: 'Beberapa produk tidak valid atau bukan milik toko ini' }, { status: 400, headers: NO_STORE })
  }

  const { data: promo, error } = await supabase
    .from('promos')
    .insert({
      store_id: store.id,
      name: nameCheck.value,
      description: descriptionCheck.value,
      type,
      value: valueCheck.value,
      product_ids: productsCheck.ids,
      usage_limit_per_phone: usageCheck.value,
      starts_at: startsCheck.iso,
      ends_at: endsCheck.iso,
      is_active: activeCheck.provided ? activeCheck.value : true,
    })
    .select()
    .single()

  if (error) {
    console.error('Gagal membuat promo', { code: error.code, message: error.message })
    return NextResponse.json({ error: 'Gagal membuat promo' }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json({ promo }, { headers: NO_STORE })
}