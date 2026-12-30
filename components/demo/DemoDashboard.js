'use client'

import { useMemo } from 'react'
import { Clock3, Receipt, TrendingUp, UtensilsCrossed } from 'lucide-react'
import { formatRupiah } from '@/lib/format'
import {
  revenueByCategory,
  revenueByMethod,
  summarizeItems,
} from './demoUtils'
import styles from './demo.module.css'

const LOW_STOCK_THRESHOLD = 10

/**
 * Ringkasan toko demo. Angka dihitung ulang dari state transaksi yang sama
 * dengan layar Kasir, jadi setiap pembayaran langsung terlihat di sini.
 */
export default function DemoDashboard({ storeName, transactions, products, tickets }) {
  const stats = useMemo(() => {
    const revenue = transactions.reduce((sum, tx) => sum + tx.total, 0)
    const count = transactions.length
    return {
      revenue,
      count,
      average: count > 0 ? revenue / count : 0,
      activeQueue: tickets.filter((ticket) => ticket.status !== 'done').length,
    }
  }, [transactions, tickets])

  const categoryData = useMemo(() => revenueByCategory(transactions), [transactions])
  const methodData = useMemo(() => revenueByMethod(transactions), [transactions])
  const maxCategory = Math.max(1, ...categoryData.map((row) => row.amount))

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
        {transactions.length > 8 && (
          <p className={styles.smallNote}>
            <UtensilsCrossed size={13} aria-hidden="true" /> Menampilkan 8 transaksi terbaru
            dari {transactions.length} transaksi demo.
          </p>
        )}
      </section>
    </div>
  )
}
