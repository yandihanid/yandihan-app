'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import FilterPills from '@/components/ui/FilterPills'
import { formatRupiah, formatDateTimeWib } from '@/lib/format'

/**
 * `created_at` dari payload Realtime tidak selalu ISO penuh: kadang pemisahnya
 * spasi, kadang tanpa penanda zona sama sekali. Tanpa penanda zona, `Date`
 * memperlakukannya sebagai waktu LOKAL browser — salah, karena kolomnya
 * `timestamptz` yang selalu UTC. Karena itu dinormalkan dulu ke epoch ms, bukan
 * dibandingkan sebagai string.
 */
function toMs(value) {
  if (!value) return NaN
  let s = String(value).trim().replace(' ', 'T')
  if (!/(?:[Zz]|[+-]\d{2}:?\d{2})$/.test(s)) s += 'Z'
  return Date.parse(s)
}

const TIME_TABS = [
  ['TODAY', 'Hari Ini'],
  ['THIS_MONTH', 'Bulan Ini'],
  ['ALL_TIME', 'Semua Waktu'],
]

const METHOD_TABS = [
  ['ALL', 'Semua'],
  ['CASH', 'Tunai'],
  ['QRIS/TF', 'QRIS/TF'],
]

/**
 * Daftar transaksi + total, diperbarui lewat Supabase Realtime.
 *
 * `rangeStart`/`rangeEnd` datang dari server (lib/time.js, zona WIB) dan
 * setengah-terbuka. Sebelumnya komponen ini menghitung sendiri batas "hari ini"
 * dari `new Date()` di BROWSER, sementara halaman servernya menghitung batas
 * yang sama dari jam mesin server (UTC di Vercel). Akibatnya transaksi jam
 * 23:30 WIB bisa muncul di satu sisi dan hilang di sisi lain (temuan C5).
 * Sekarang keduanya memakai satu batas yang sama.
 *
 * State daftar direset oleh `key` di komponen induk saat filter berubah, bukan
 * oleh useEffect yang menulis state.
 */
export default function RealtimeTransactions({
  initialTransactions,
  initialTotal,
  initialCount,
  totalPartial = false,
  listLimit = null,
  storeId,
  filter,
  timeFilter,
  rangeStart,
  rangeEnd,
}) {
  const initialList = initialTransactions || []
  const router = useRouter()
  const [transactions, setTransactions] = useState(initialList)
  const [totalIncome, setTotalIncome] = useState(() =>
    Number.isFinite(Number(initialTotal))
      ? Number(initialTotal)
      : initialList.reduce((sum, tx) => sum + (tx.status === 'refunded' ? 0 : Number(tx.amount || 0)), 0)
  )
  const [transactionCount, setTransactionCount] = useState(() =>
    Number.isFinite(Number(initialCount))
      ? Number(initialCount)
      : initialList.filter((tx) => tx.status !== 'refunded').length
  )

  const timeItems = TIME_TABS.map(([value, label]) => ({
    value,
    label,
    href: `/dashboard?filter=${encodeURIComponent(filter)}&time=${value}`,
  }))
  const methodItems = METHOD_TABS.map(([value, label]) => ({
    value,
    label,
    href: `/dashboard?filter=${encodeURIComponent(value)}&time=${timeFilter}`,
  }))

  // Menyimpan ID yang sudah diterima supaya transaksi yang sama tidak dihitung
  // dua kali saat channel Realtime reconnect dan mengirim ulang payload.
  const seenIdsRef = useRef(new Set(initialList.map((tx) => tx.id)))
  const statusByIdRef = useRef(new Map(initialList.map((tx) => [tx.id, tx.status || 'completed'])))
  const wasSubscribedRef = useRef(false)

  useEffect(() => {
    const startMs = rangeStart ? Date.parse(rangeStart) : null
    const endMs = rangeEnd ? Date.parse(rangeEnd) : null
    let cancelled = false
    let removeChannel = null

    async function subscribe() {
      // Impor dinamis: supabase-js + Realtime (~238 KB) baru diunduh setelah
      // halaman tampil, bukan ikut menahan first load dashboard.
      const { createClient } = await import('@/utils/supabase/client')
      if (cancelled) return

      const supabase = createClient()
      const channel = supabase
        .channel(`realtime:transactions:${storeId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'transactions', filter: `store_id=eq.${storeId}` },
          async (payload) => {
            const newTx = payload.new
            if (!newTx || cancelled) return

            // Filter metode & rentang waktu diterapkan lagi di sini karena
            // Realtime hanya bisa memfilter store_id.
            if (filter !== 'ALL' && newTx.payment_method !== filter) return

            const txMs = toMs(newTx.created_at)
            if (Number.isFinite(txMs)) {
              if (startMs !== null && txMs < startMs) return
              if (endMs !== null && txMs >= endMs) return
            }

            let cashier = null
            if (newTx.cashier_id) {
              const { data } = await supabase
                .from('cashiers')
                .select('name')
                .eq('id', newTx.cashier_id)
                .maybeSingle()
              cashier = data ?? null
            }

            if (cancelled) return
            if (seenIdsRef.current.has(newTx.id)) return
            seenIdsRef.current.add(newTx.id)
            statusByIdRef.current.set(newTx.id, newTx.status || 'completed')

            setTransactions((prev) => {
              const next = [{ ...newTx, cashiers: cashier }, ...prev]
              return listLimit ? next.slice(0, listLimit) : next
            })
            if (newTx.status !== 'refunded') {
              setTotalIncome((prev) => prev + Number(newTx.amount || 0))
              setTransactionCount((prev) => prev + 1)
            }
          }
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'transactions', filter: `store_id=eq.${storeId}` },
          (payload) => {
            const updated = payload.new
            if (!updated || cancelled) return
            setTransactions((prev) =>
              prev.map((tx) => (tx.id === updated.id ? { ...tx, ...updated, cashiers: tx.cashiers } : tx))
            )
            // Status berubah menjadi refunded: keluarkan dari total & hitungan.
            // payload.old hanya berisi PK (replica identity default), jadi
            // status sebelumnya dilacak lewat statusByIdRef.
            const before = statusByIdRef.current.get(updated.id)
            statusByIdRef.current.set(updated.id, updated.status)
            if (updated.status === 'refunded' && before !== 'refunded') {
              setTotalIncome((prev) => Math.max(0, prev - Number(updated.amount || 0)))
              setTransactionCount((prev) => Math.max(0, prev - 1))
            }
          }
        )
        .subscribe((status) => {
          // Reconnect: ambil ulang data server supaya tidak ada transaksi
          // yang terlewat selama channel putus (data basi senyap).
          if (status === 'SUBSCRIBED') {
            if (wasSubscribedRef.current) router.refresh()
            wasSubscribedRef.current = true
          }
        })

      removeChannel = () => supabase.removeChannel(channel)
    }

    // Gagal memuat chunk (mis. offline) bukan alasan mematahkan halaman:
    // daftar transaksi dari server tetap tampil.
    subscribe().catch(() => {})

    return () => {
      cancelled = true
      removeChannel?.()
    }
  }, [storeId, filter, rangeStart, rangeEnd, listLimit, router])

  return (
    <>
      <div className="card animate-fade-in" style={{ backgroundColor: 'var(--primary-color)', color: 'white' }}>
        <p style={{ opacity: 0.8, display: 'flex', alignItems: 'center' }}>
          Total Pemasukan {filter !== 'ALL' ? `(${filter})` : ''}
          <span style={{ fontSize: '0.75rem', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 8px', borderRadius: '12px', marginLeft: '10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span aria-hidden="true" style={{ width: '6px', height: '6px', backgroundColor: '#86efac', borderRadius: '50%', animation: 'pulse 2s infinite' }}></span> Live
          </span>
        </p>
        <h3 style={{ fontSize: '2.5rem', fontWeight: 'bold', margin: '0.5rem 0 0 0' }}>{formatRupiah(totalIncome)}</h3>
        <p style={{ margin: '0.35rem 0 0', opacity: 0.8, fontSize: '0.8rem' }}>
          {transactionCount.toLocaleString('id-ID')} transaksi
          {totalPartial ? ' · total hanya dari daftar yang dimuat' : ''}
        </p>
      </div>

      <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <h3 style={{ fontSize: '1.25rem', fontWeight: '600', margin: 0 }}>Riwayat Transaksi</h3>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <FilterPills items={timeItems} value={timeFilter} label="Rentang waktu" />
            <FilterPills items={methodItems} value={filter} label="Metode pembayaran" />
          </div>
        </div>
        {listLimit && (transactionCount > transactions.length || totalPartial) && (
          <p style={{ margin: 0, padding: '0.75rem 1.5rem', color: 'var(--text-muted)', fontSize: '0.85rem', borderBottom: '1px solid var(--border-color)' }}>
            Menampilkan {transactions.length.toLocaleString('id-ID')} transaksi terbaru
            {transactionCount > transactions.length ? ` dari ${transactionCount.toLocaleString('id-ID')} transaksi` : ''}.
            {' '}
            {totalPartial
              ? 'Total di atas hanya dari daftar yang dimuat.'
              : 'Total di atas mencakup seluruh periode.'}
          </p>
        )}
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Kasir</th>
                <th>Produk</th>
                <th>Metode</th>
                <th>Nominal</th>
                <th>Bukti</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>Belum ada transaksi.</td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className="animate-fade-in">
                    {/* Dulu toLocaleString('id-ID') tanpa timeZone: jam yang
                        tampil ikut zona mesin yang merendernya. */}
                    <td>{formatDateTimeWib(toMs(tx.created_at))}</td>
                    <td>{tx.cashiers?.name || 'Tidak diketahui'}</td>
                    <td>
                      <div>{tx.product_name}</div>
                      {tx.status === 'refunded' && (
                        <div style={{ fontSize: '0.7rem', color: '#b91c1c', fontWeight: '700', marginTop: '0.15rem' }}>
                          REFUNDED
                        </div>
                      )}
                      {tx.customer_name && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                          👤 {tx.customer_name}
                          {tx.customer_phone ? ` (${tx.customer_phone})` : ''}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        style={{
                          padding: '0.25rem 0.5rem',
                          borderRadius: '99px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          backgroundColor: tx.payment_method === 'CASH' ? '#d1fae5' : '#dbeafe',
                          color: tx.payment_method === 'CASH' ? '#065f46' : '#1e40af',
                        }}
                      >
                        {tx.payment_method}
                      </span>
                    </td>
                    <td style={{ fontWeight: '500' }}>
                      <div>{formatRupiah(tx.amount)}</div>
                      {tx.discount_percent > 0 && (
                        <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: '700', marginTop: '0.15rem' }}>
                          🏷️ {tx.discount_percent}% OFF
                        </div>
                      )}
                      {Number(tx.promo_discount || 0) > 0 && (
                        <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: '700', marginTop: '0.15rem' }}>
                          🎟️ Promo -{formatRupiah(tx.promo_discount)}
                        </div>
                      )}
                    </td>
                    <td>
                      {tx.receipt_display_url ? (
                        <a href={tx.receipt_display_url} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline', color: 'var(--primary-color)' }}>Lihat</a>
                      ) : tx.receipt_path || tx.receipt_url ? (
                        // Baris realtime belum sempat ditandatangani server;
                        // tautan langsung tidak ada karena bucket privat.
                        // Teks penanda saja — tautan muncul setelah muat ulang.
                        <span style={{ color: 'var(--text-muted)' }} title="Bukti terunggah. Muat ulang halaman untuk membukanya.">
                          Terlampir
                        </span>
                      ) : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
