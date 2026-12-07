import { NextResponse } from 'next/server'
import { verifyXenditCallbackToken } from '@/lib/xendit'
import { createServiceClient } from '@/utils/supabase/service'
import { checkRateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit'

const NO_STORE = { 'cache-control': 'private, no-store' }

/**
 * Callback Xendit untuk pencairan (disbursement).
 *
 * Xendit mengirim status pencairan melalui header `x-callback-token` dan body JSON.
 * Token ini dibandingkan dengan `XENDIT_CALLBACK_TOKEN` di env.
 * Jika status DISBURSED → tandai payout sebagai `paid`.
 * Jika status FAILED → tandai payout sebagai `failed` dengan alasan.
 * Jika status PENDING → jangan ubah apa-apa (masih diproses bank).
 *
 * Kalau update ke database gagal, balas 500 supaya Xendit mencoba lagi. Kalau
 * tetap dibalas 200, status payout bisa tertinggal selamanya padahal uangnya
 * sudah sampai di rekening toko.
 */
export async function POST(req) {
  // Callback ini memakai token statis. Rate limit mencegah percobaan token
  // secara terus-menerus dan badai retry dari sumber yang sama.
  const rate = await checkRateLimit(`xendit:disbursement:${clientIp(req)}`, {
    limit: 60,
    windowSeconds: 60,
  })
  if (!rate.allowed) return tooManyRequests(rate.retryAfter)

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Body tidak valid' }, { status: 400, headers: NO_STORE })
  }

  const callbackToken = req.headers.get('x-callback-token')
  if (!verifyXenditCallbackToken(callbackToken)) {
    return NextResponse.json({ error: 'Token tidak valid' }, { status: 401, headers: NO_STORE })
  }

  const rawExternalId = body?.external_id ?? body?.externalId
  const externalId = typeof rawExternalId === 'string' ? rawExternalId.trim() : ''
  if (!externalId || externalId.length > 200) {
    return NextResponse.json(
      { error: 'external_id tidak ada di body' },
      { status: 400, headers: NO_STORE }
    )
  }

  const status = typeof body?.status === 'string' ? body.status.trim().toUpperCase() : ''
  if (!status) {
    return NextResponse.json({ error: 'status tidak ada di body' }, { status: 400, headers: NO_STORE })
  }

  const supa = createServiceClient()
  const { data: payout, error: fetchError } = await supa
    .from('store_payouts')
    .select('*')
    .eq('external_id', externalId)
    .maybeSingle()

  if (fetchError) {
    console.error('Gagal membaca pencairan', {
      externalId,
      code: fetchError.code,
      message: fetchError.message,
    })
    return NextResponse.json({ error: 'Gagal membaca pencairan' }, { status: 500, headers: NO_STORE })
  }
  if (!payout) {
    return NextResponse.json({ error: 'Pencairan tidak ditemukan' }, { status: 404, headers: NO_STORE })
  }

  // Jika sudah pernah dicairkan, abaikan request duplikat.
  if (payout.status === 'paid' || payout.status === 'failed') {
    return NextResponse.json(
      { status: payout.status, message: 'Sudah diproses' },
      { status: 200, headers: NO_STORE }
    )
  }

  const failureReason = String(body?.failure_reason || body?.error_code || '').slice(0, 500) || null

  if (status === 'DISBURSED') {
    const now = new Date().toISOString()
    const { data, error } = await supa
      .from('store_payouts')
      .update({
        status: 'paid',
        paid_at: now,
        failure_reason: null,
        updated_at: now,
      })
      .eq('id', payout.id)
      .select('status')
      .maybeSingle()

    if (error || !data) {
      console.error('Gagal menandai pencairan lunas', {
        payoutId: payout.id,
        code: error?.code,
        message: error?.message,
      })
      return NextResponse.json(
        { error: 'Gagal memperbarui status pencairan' },
        { status: 500, headers: NO_STORE }
      )
    }

    return NextResponse.json(
      { status: data.status, message: 'Diperbarui' },
      { status: 200, headers: NO_STORE }
    )
  }

  if (status === 'FAILED') {
    const { data, error } = await supa
      .from('store_payouts')
      .update({
        status: 'failed',
        failure_reason: failureReason || 'Pencairan ditolak Xendit',
        updated_at: new Date().toISOString(),
      })
      .eq('id', payout.id)
      .select('status')
      .maybeSingle()

    if (error || !data) {
      console.error('Gagal menandai pencairan gagal', {
        payoutId: payout.id,
        code: error?.code,
        message: error?.message,
      })
      return NextResponse.json(
        { error: 'Gagal memperbarui status pencairan' },
        { status: 500, headers: NO_STORE }
      )
    }

    return NextResponse.json(
      { status: data.status, message: 'Diperbarui' },
      { status: 200, headers: NO_STORE }
    )
  }

  if (status === 'PENDING') {
    // Masih diproses bank — tidak perlu mengubah status di sini.
    return NextResponse.json(
      { status: payout.status, message: 'Masih diproses' },
      { status: 200, headers: NO_STORE }
    )
  }

  // Status tidak dikenal — catat saja, tetapi jangan minta Xendit mengulang.
  console.warn('Status pencairan tidak dikenal', { payoutId: payout.id, status })
  return NextResponse.json(
    { status: payout.status, message: 'Status tidak dikenal' },
    { status: 200, headers: NO_STORE }
  )
}
