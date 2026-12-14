import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import InventoryLocked from '../InventoryLocked'
import {
  LEDGER_PAGE_SIZE,
  LEDGER_TYPE_LABELS,
  applyLedgerFilters,
  hasLedgerFilters,
  ledgerExportHref,
  ledgerHref,
  parseLedgerFilters,
} from '@/lib/ledger'
import { wibLabel } from '@/lib/time'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import RefundForm from './RefundForm'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Kartu Stok / Ledger',
}

function Pagination({ filters, page, totalPages }) {
  if (totalPages <= 1) return null

  return (
    <nav
      aria-label="Navigasi halaman kartu stok"
      style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1rem' }}
    >
      {page > 1 ? (
        <Link href={ledgerHref(filters, page - 1)} className="btn btn-secondary btn-sm">
          Sebelumnya
        </Link>
      ) : (
        <span className="btn btn-secondary btn-sm" aria-disabled="true">Sebelumnya</span>
      )}
      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        Halaman {page} dari {totalPages}
      </span>
      {page < totalPages ? (
        <Link href={ledgerHref(filters, page + 1)} className="btn btn-secondary btn-sm">
          Berikutnya
        </Link>
      ) : (
        <span className="btn btn-secondary btn-sm" aria-disabled="true">Berikutnya</span>
      )}
    </nav>
  )
}

export default async function LedgerPage({ searchParams }) {
  await verifySession('/dashboard/inventory/ledger')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Kartu Stok / Ledger</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melihat kartu stok.
        </Alert>
      </div>
    )
  }

  if (!hasInventoryFeature(store)) return <InventoryLocked />

  const params = (await searchParams) || {}
  const filters = parseLedgerFilters(params)
  const supabase = await createClient()

  // Query ledger dibatasi di database: filter, urutan, dan satu halaman saja.
  // Daftar bahan baku hanya untuk pilihan filter, jadi bisa diambil bersamaan.
  let ledgerQuery = supabase
    .from('stock_ledgers')
    .select(`
      id, ingredient_id, ref_type, ref_id, type, qty_change, qty_before,
      qty_after, reason_code, notes, created_at,
      ingredients ( name, unit )
    `, { count: 'exact' })
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
    .range((filters.page - 1) * LEDGER_PAGE_SIZE, filters.page * LEDGER_PAGE_SIZE - 1)
  ledgerQuery = applyLedgerFilters(ledgerQuery, filters)

  const [
    { data: ledgers, error: ledgersError, count },
    { data: ingredients, error: ingredientsError },
  ] = await Promise.all([
    ledgerQuery,
    supabase
      .from('ingredients')
      .select('id, name')
      .eq('store_id', store.id)
      .order('name', { ascending: true }),
  ])

  const needsMigration = Boolean(ledgersError || ingredientsError)
  const ledgerRows = needsMigration ? [] : (ledgers || [])
  const ingredientRows = needsMigration ? [] : (ingredients || [])
  const total = needsMigration ? 0 : (count ?? 0)
  const totalPages = Math.max(1, Math.ceil(total / LEDGER_PAGE_SIZE))
  if (total > 0 && filters.page > totalPages) redirect(ledgerHref(filters, totalPages))
  const filtersActive = hasLedgerFilters(filters)
  const firstRow = ledgerRows.length ? (filters.page - 1) * LEDGER_PAGE_SIZE + 1 : 0
  const lastRow = ledgerRows.length ? firstRow + ledgerRows.length - 1 : 0

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 className="dashboard-page-title">Kartu Stok / Ledger</h2>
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

      <form method="get" className="card" style={{ padding: '1rem', display: 'grid', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0 }}>Filter Mutasi</h3>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Pilih bahan baku, tipe, atau rentang tanggal. Filter ikut terbawa ke file CSV.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {filtersActive && (
              <Link href="/dashboard/inventory/ledger" className="btn btn-secondary btn-sm">
                Reset
              </Link>
            )}
            <a className="btn btn-secondary btn-sm" href={ledgerExportHref(store.id, filters)}>
              Download CSV
            </a>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
          <label className="form-group" style={{ flex: '1 1 200px' }}>
            <span className="label">Bahan Baku</span>
            <select className="input" name="ingredient" defaultValue={filters.ingredient}>
              <option value="">Semua bahan baku</option>
              {ingredientRows.map((ingredient) => (
                <option key={ingredient.id} value={ingredient.id}>{ingredient.name}</option>
              ))}
            </select>
          </label>

          <label className="form-group" style={{ flex: '1 1 160px' }}>
            <span className="label">Tipe Mutasi</span>
            <select className="input" name="type" defaultValue={filters.type}>
              <option value="">Semua tipe</option>
              {Object.entries(LEDGER_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <label className="form-group" style={{ flex: '1 1 160px' }}>
            <span className="label">Dari tanggal</span>
            <input className="input" type="date" name="from" defaultValue={filters.from} />
          </label>

          <label className="form-group" style={{ flex: '1 1 160px' }}>
            <span className="label">Sampai tanggal</span>
            <input className="input" type="date" name="to" defaultValue={filters.to} />
          </label>

          <button className="btn btn-primary" type="submit">Terapkan filter</button>
        </div>
      </form>

      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3 style={{ margin: 0 }}>Riwayat Mutasi Stok</h3>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            {total ? `Menampilkan ${firstRow}–${lastRow} dari ${total} mutasi` : 'Tidak ada mutasi'}
          </p>
        </div>

        {ledgerRows.length ? (
          <div className="table-scroll" style={{ marginTop: '1rem' }}>
            <table>
              <thead>
                <tr>
                  <th>Waktu (WIB)</th>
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
                        {row.created_at ? wibLabel(row.created_at, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}
                      </td>
                      <td style={{ fontSize: '0.875rem' }}>{ing?.name || '-'}</td>
                      <td style={{ fontSize: '0.875rem' }}>
                        {LEDGER_TYPE_LABELS[row.type] || row.type}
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
            title={filtersActive ? 'Tidak ada mutasi yang cocok' : 'Belum ada mutasi stok'}
          >
            {filtersActive ? (
              <>
                Coba ubah bahan baku, tipe, atau rentang tanggal, atau{' '}
                <Link href="/dashboard/inventory/ledger">reset filter</Link>.
              </>
            ) : (
              'Mutasi stok akan muncul di sini setelah terjual penjualan, pembelian, sisa buang, atau hasil opname.'
            )}
          </EmptyState>
        )}

        <Pagination filters={filters} page={filters.page} totalPages={totalPages} />
      </section>
    </div>
  )
}
