import Link from 'next/link'
import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import RefundForm from './RefundForm'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Kartu Stok / Ledger',
}

const TYPE_LABEL = {
  SALE: 'Penjualan',
  PURCHASE: 'Pembelian',
  WASTE: 'Sisa Buang',
  OPNAME_ADJUSTMENT: 'Koreksi Opname',
  REFUND: 'Retur Stok',
}

export default async function LedgerPage() {
  await verifySession('/dashboard/inventory/ledger')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Kartu Stok / Ledger</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melihat kartu stok.
        </Alert>
      </div>
    )
  }

  const supabase = await createClient()

  // Ledger dan daftar bahan baku independen, jadi jalankan bersamaan.
  const [
    { data: ledgers, error: ledgersError },
    { data: ingredients, error: ingredientsError },
  ] = await Promise.all([
    // Semua ledger toko dengan nama bahan baku.
    supabase
      .from('stock_ledgers')
      .select(`
        id, ingredient_id, ref_type, ref_id, type, qty_change, qty_before,
        qty_after, reason_code, notes, created_at,
        ingredients ( name, unit )
      `)
      .eq('store_id', store.id)
      .order('created_at', { ascending: false }),
    // Semua bahan baku untuk filter.
    supabase
      .from('ingredients')
      .select('id, name')
      .eq('store_id', store.id)
      .order('name', { ascending: true }),
  ])

  let ledgerRows = ledgers || []
  let ingredientRows = ingredients || []
  let needsMigration = false

  if (ledgersError || ingredientsError) {
    needsMigration = true
    ledgerRows = []
    ingredientRows = []
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '600' }}>Kartu Stok / Ledger</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Riwayat mutasi stok bahan baku: SALE (penjualan), PURCHASE
            (pembelian), WASTE (sisa buang), OPNAME_ADJUSTMENT (koreksi opname),
            dan REFUND (retur stok).
          </p>
        </div>
        <Link href="/dashboard/inventory" className="btn btn-secondary">
          Kembali ke Bahan Baku
        </Link>
      </div>

      {needsMigration && (
        <Alert variant="warning" live={false}>
          Tabel stock_ledgers belum tersedia. Jalankan migrasi 0025, 0026, dan 0027 di
          Supabase SQL Editor lalu muat ulang halaman ini.
        </Alert>
      )}

      <section className="card">
        <h3>Retur / Void Stok Transaksi</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '0.75rem' }}>
          Kembalikan stok transaksi yang sudah dibayar (produk Satuan/Titipan
          dan Resep). Stok akan dikembalikan ke bahan baku dan dicatat di ledger.
        </p>
        <RefundForm storeId={store.id} />
      </section>

      <section className="card">
        <h3>Riwayat Mutasi Stok</h3>
        {ledgerRows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Bahan Baku</th>
                  <th>Tipe</th>
                  <th>Perubahan</th>
                  <th>Sebelum</th>
                  <th>Sesudah</th>
                  <th>Alasan</th>
                  <th>Referensi</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {ledgerRows.map((row) => {
                  const ing = row.ingredients
                  const change = Number(row.qty_change ?? 0)
                  return (
                    <tr key={row.id}>
                      <td style={{ fontSize: '0.875rem' }}>
                        {row.created_at ? new Date(row.created_at).toLocaleString('id-ID') : '-'}
                      </td>
                      <td style={{ fontSize: '0.875rem' }}>{ing?.name || '-'}</td>
                      <td style={{ fontSize: '0.875rem' }}>
                        {TYPE_LABEL[row.type] || row.type}
                      </td>
                      <td style={{ fontSize: '0.875rem', fontWeight: '600', color: change >= 0 ? 'var(--success-color)' : 'var(--danger-color)' }}>
                        {change >= 0 ? '+' : ''}{change}
                      </td>
                      <td style={{ fontSize: '0.875rem' }}>{Number(row.qty_before ?? 0)}</td>
                      <td style={{ fontSize: '0.875rem' }}>{Number(row.qty_after ?? 0)}</td>
                      <td style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{row.reason_code || '-'}</td>
                      <td style={{ fontSize: '0.875rem' }}>{row.ref_type || '-'}</td>
                      <td style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{row.notes || '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={
              <span aria-hidden="true" style={{ fontSize: '32px' }}>📋</span>
            }
            title="Belum ada mutasi stok"
          >
            Mutasi stok akan muncul di sini setelah terjual penjualan, pembelian,
            sisa buang, atau hasil opname.
          </EmptyState>
        )}
      </section>
    </div>
  )
}

