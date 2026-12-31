'use client'

import { useMemo, useState } from 'react'
import {
  Clock3,
  Download,
  Package,
  Plus,
  Receipt,
  Tag,
  TrendingUp,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import { formatRupiah } from '@/lib/format'
import {
  reportPaymentSplit,
  reportTopProducts,
  revenueByCategory,
  revenueByMethod,
  summarizeItems,
} from './demoUtils'
import styles from './demo.module.css'

const LOW_STOCK_THRESHOLD = 10

const DASH_TABS = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'laporan', label: 'Laporan & CSV' },
  { id: 'produk', label: 'Produk & Stok' },
  { id: 'promo', label: 'Promo' },
  { id: 'pelanggan', label: 'Pelanggan' },
]

/**
 * Ringkasan toko demo. Angka dihitung ulang dari state transaksi yang sama
 * dengan layar Kasir, jadi setiap pembayaran langsung terlihat di sini.
 */
export default function DemoDashboard({
  storeName,
  transactions,
  products,
  tickets,
  promos = [],
  customers = [],
  onAdjustStock,
  onAddProduct,
  onTogglePromo,
  onAddPromo,
}) {
  const [dashTab, setDashTab] = useState('ringkasan')
  const [methodFilter, setMethodFilter] = useState('ALL')
  const [newProdName, setNewProdName] = useState('')
  const [newProdPrice, setNewProdPrice] = useState('')
  const [newProdStock, setNewProdStock] = useState('20')
  const [newPromoName, setNewPromoName] = useState('')
  const [newPromoValue, setNewPromoValue] = useState('10')

  const filteredTransactions = useMemo(() => {
    if (methodFilter === 'ALL') return transactions
    return transactions.filter((tx) => (tx.payment_method || tx.method) === methodFilter)
  }, [transactions, methodFilter])

  const stats = useMemo(() => {
    const revenue = filteredTransactions.reduce((sum, tx) => sum + (tx.amount || tx.total || 0), 0)
    const count = filteredTransactions.length
    return {
      revenue,
      count,
      average: count > 0 ? revenue / count : 0,
      activeQueue: tickets.filter((ticket) => ticket.status !== 'done').length,
    }
  }, [filteredTransactions, tickets])

  const categoryData = useMemo(() => revenueByCategory(filteredTransactions), [filteredTransactions])
  const methodData = useMemo(() => revenueByMethod(transactions), [transactions])
  const maxCategory = Math.max(1, ...categoryData.map((row) => row.amount))

  const topProducts = useMemo(() => {
    const map = new Map()
    for (const tx of transactions) {
      const items = tx.transaction_items || tx.items || []
      for (const item of items) {
        const prev = map.get(item.name) || { name: item.name, qty: 0, revenue: 0 }
        prev.qty += item.qty || 0
        prev.revenue += item.line_total != null ? item.line_total : (item.price || item.unit_price || 0) * (item.qty || 0)
        map.set(item.name, prev)
      }
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5)
  }, [transactions])

  function downloadCsv() {
    const header = 'ID,Waktu,Metode,Total,Item\n'
    const rows = transactions
      .map((tx) => {
        const id = tx.id
        const time = tx.time || ''
        const method = tx.payment_method || tx.method || ''
        const total = tx.amount || tx.total || 0
        const items = summarizeItems(tx.transaction_items || tx.items).replace(/,/g, ';')
        return `${id},${time},${method},${total},"${items}"`
      })
      .join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'laporan-demo-pos.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const lowStock = useMemo(
    () =>
      products
        .filter((product) => product.stock <= LOW_STOCK_THRESHOLD)
        .sort((a, b) => a.stock - b.stock),
    [products]
  )

  return (
    <div className={styles.dashboard}>
      <div className={styles.dashHead}>
        <div>
          <h3 className={styles.panelTitle}>Ringkasan Toko</h3>
          <p className={styles.panelSub}>{storeName} · data simulasi hari ini</p>
        </div>
        <span className={styles.liveBadge}>
          <span className={styles.liveDot} aria-hidden="true" />
          Realtime demo
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '1rem' }} role="tablist" aria-label="Menu Dashboard">
        {DASH_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={dashTab === t.id}
            className={dashTab === t.id ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setDashTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {dashTab === 'ringkasan' && (
        <>
          <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.85rem' }}>
            {['ALL', 'CASH', 'QRIS/TF'].map((m) => (
              <button
                key={m}
                type="button"
                className={methodFilter === m ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                onClick={() => setMethodFilter(m)}
              >
                {m === 'ALL' ? 'Semua Metode' : m}
              </button>
            ))}
          </div>

      <div className={styles.statGrid}>
        <div className={`${styles.statCard} ${styles.statPrimary}`}>
          <span>Omzet hari ini</span>
          <strong>{formatRupiah(stats.revenue)}</strong>
          <small>
            <TrendingUp size={14} aria-hidden="true" />
            {stats.count} transaksi tercatat
          </small>
        </div>
        <div className={styles.statCard}>
          <span>Transaksi</span>
          <strong>{stats.count}</strong>
          <small>
            <Receipt size={14} aria-hidden="true" />
            Termasuk transaksi baru dari demo
          </small>
        </div>
        <div className={styles.statCard}>
          <span>Rata-rata / transaksi</span>
          <strong>{formatRupiah(stats.average)}</strong>
          <small>Dihitung otomatis dari omzet</small>
        </div>
        <div className={styles.statCard}>
          <span>Antrean dapur aktif</span>
          <strong>{stats.activeQueue}</strong>
          <small>
            <Clock3 size={14} aria-hidden="true" />
            {stats.activeQueue} tiket belum selesai
          </small>
        </div>
      </div>

      <div className={styles.dashGrid}>
        <section className={styles.panelCard} aria-labelledby="demo-chart-title">
          <h4 id="demo-chart-title" className={styles.cardTitle}>
            Penjualan per kategori
          </h4>
          <div className={styles.barList}>
            {categoryData.map(({ category, amount }) => (
              <div key={category} className={styles.barRow}>
                <div className={styles.barHead}>
                  <span>{category}</span>
                  <strong>{formatRupiah(amount)}</strong>
                </div>
                <div className={styles.barTrack} aria-hidden="true">
                  <span
                    className={styles.barFill}
                    style={{ width: `${Math.round((amount / maxCategory) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className={styles.paySplit}>
            <div>
              <span className={styles.dotCash} aria-hidden="true" />
              Tunai <strong>{formatRupiah(methodData.cash)}</strong>
            </div>
            <div>
              <span className={styles.dotQris} aria-hidden="true" />
              QRIS / Transfer <strong>{formatRupiah(methodData.qris)}</strong>
            </div>
          </div>
        </section>

        <section className={styles.panelCard} aria-labelledby="demo-stock-title">
          <h4 id="demo-stock-title" className={styles.cardTitle}>
            Stok menipis <span>≤ {LOW_STOCK_THRESHOLD}</span>
          </h4>
          {lowStock.length === 0 ? (
            <p className={styles.mutedText}>Semua stok masih di atas {LOW_STOCK_THRESHOLD}.</p>
          ) : (
            <ul className={styles.stockList}>
              {lowStock.map((product) => (
                <li key={product.id}>
                  <span>
                    {product.emoji} {product.name}
                  </span>
                  <span className={product.stock === 0 ? styles.stockOut : styles.stockLow}>
                    {product.stock === 0 ? 'Habis' : `${product.stock} tersisa`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className={styles.smallNote}>
            Stok berkurang otomatis setiap transaksi dibayar di tab Kasir.
          </p>
        </section>
      </div>

      <section className={styles.panelCard} aria-labelledby="demo-tx-title">
        <div className={styles.cardHead}>
          <h4 id="demo-tx-title" className={styles.cardTitle}>
            Transaksi terbaru
          </h4>
          <span className={styles.catalogCount}>{transactions.length} transaksi</span>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.txTable}>
            <thead>
              <tr>
                <th scope="col">Waktu</th>
                <th scope="col">Transaksi</th>
                <th scope="col">Metode</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {transactions.slice(0, 8).map((tx) => (
                <tr key={tx.id}>
                  <td>{tx.time}</td>
                  <td>
                    <strong>{tx.id}</strong>
                    <span className={styles.txItems}>{summarizeItems(tx.items)}</span>
                  </td>
                  <td>
                    <span
                      className={`${styles.methodTag} ${
                        tx.method === 'CASH' ? styles.methodTagCash : styles.methodTagQris
                      }`}
                    >
                      {tx.method === 'CASH' ? 'Tunai' : 'QRIS/TF'}
                    </span>
                  </td>
                  <td className={styles.txTotal}>{formatRupiah(tx.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filteredTransactions.length > 8 && (
          <p className={styles.smallNote}>
            <UtensilsCrossed size={13} aria-hidden="true" /> Menampilkan 8 transaksi terbaru
            dari {filteredTransactions.length} transaksi demo.
          </p>
        )}
      </section>
        </>
      )}

      {dashTab === 'laporan' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h4 className={styles.cardTitle} style={{ margin: 0 }}>Laporan Penjualan &amp; Top Produk</h4>
            <button type="button" className="btn btn-primary btn-sm" onClick={downloadCsv}>
              <Download size={15} aria-hidden="true" />
              Download CSV
            </button>
          </div>
          <section className={styles.card}>
            <h5 className={styles.cardTitle}>Top 5 Produk Terlaris</h5>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.5rem' }}>
              {topProducts.map((item, idx) => (
                <li key={item.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span>{idx + 1}. {item.name} ({item.qty}×)</span>
                  <strong>{formatRupiah(item.revenue)}</strong>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {dashTab === 'produk' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <section className={styles.card}>
            <h4 className={styles.cardTitle}>Tambah Produk Demo</h4>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!newProdName.trim() || !newProdPrice) return
                onAddProduct?.({
                  name: newProdName.trim(),
                  price: Number(newProdPrice) || 10000,
                  stock: Number(newProdStock) || 10,
                })
                setNewProdName('')
                setNewProdPrice('')
              }}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
            >
              <input
                type="text"
                className="input"
                placeholder="Nama menu baru"
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                style={{ flex: '1 1 160px' }}
              />
              <input
                type="number"
                className="input"
                placeholder="Harga (Rp)"
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                style={{ width: 120 }}
              />
              <input
                type="number"
                className="input"
                placeholder="Stok"
                value={newProdStock}
                onChange={(e) => setNewProdStock(e.target.value)}
                style={{ width: 80 }}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={15} aria-hidden="true" />
                Tambah
              </button>
            </form>
          </section>
          <section className={styles.card}>
            <h4 className={styles.cardTitle}>Kelola Stok Produk ({products.length})</h4>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {products.map((p) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem 0', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                  <div>
                    <strong>{p.emoji} {p.name}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)' }}>{formatRupiah(p.price)}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button type="button" className="qty-btn" onClick={() => onAdjustStock?.(p.id, -1)}>-</button>
                    <strong style={{ minWidth: 32, textAlign: 'center' }}>{p.stock}</strong>
                    <button type="button" className="qty-btn" onClick={() => onAdjustStock?.(p.id, 1)}>+</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {dashTab === 'promo' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <section className={styles.card}>
            <h4 className={styles.cardTitle}>Buat Promo Baru</h4>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!newPromoName.trim()) return
                onAddPromo?.({ name: newPromoName.trim(), value: Number(newPromoValue) || 10 })
                setNewPromoName('')
              }}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}
            >
              <input
                type="text"
                className="input"
                placeholder="Nama promo (mis. Diskon Sore 15%)"
                value={newPromoName}
                onChange={(e) => setNewPromoName(e.target.value)}
                style={{ flex: '1 1 200px' }}
              />
              <input
                type="number"
                className="input"
                placeholder="Diskon %"
                value={newPromoValue}
                onChange={(e) => setNewPromoValue(e.target.value)}
                style={{ width: 90 }}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Tag size={15} aria-hidden="true" />
                Buat Promo
              </button>
            </form>
          </section>
          <section className={styles.card}>
            <h4 className={styles.cardTitle}>Daftar Promo ({promos.length})</h4>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {promos.map((pr) => (
                <div key={pr.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                  <div>
                    <strong>{pr.name}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)' }}>
                      {pr.type === 'percent' ? `Diskon ${pr.value}%` : `Potongan ${formatRupiah(pr.value)}`} · Min {formatRupiah(pr.min_purchase || 0)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={pr.active ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                    onClick={() => onTogglePromo?.(pr.id)}
                  >
                    {pr.active ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {dashTab === 'pelanggan' && (
        <section className={styles.card}>
          <h4 className={styles.cardTitle} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Users size={16} aria-hidden="true" />
            Pelanggan &amp; Loyalitas ({customers.length})
          </h4>
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            {customers.map((c) => (
              <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                <div>
                  <strong>{c.name}</strong> <small style={{ color: 'var(--text-muted, #64748b)' }}>({c.phone})</small>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)' }}>
                    {c.visits} kunjungan · Total {formatRupiah(c.total_spent)}
                  </div>
                </div>
                <span className={c.visits >= 5 ? styles.countPillDone : styles.countPill}>
                  {c.visits >= 5 ? 'Diskon 10% Aktif' : `${5 - c.visits} lagi`}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
