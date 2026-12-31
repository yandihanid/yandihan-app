'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, QrCode, ShoppingBag, Sparkles, UtensilsCrossed } from 'lucide-react'
import { formatRupiah } from '@/lib/format'
import styles from './demo.module.css'

const SERVICE_FEE = 1000

/**
 * Simulasi On the Table (QR Meja):
 * Pengguna bisa melihat daftar meja, simulasi scan QR meja tertentu,
 * memilih menu, memakai promo, melihat service fee, dan mengirim pesanan
 * yang langsung masuk ke Dashboard & Dapur (KDS).
 */
export default function DemoTable({
  tables,
  products,
  promos,
  onTableOrder,
  onGoTo,
}) {
  const [selectedTableId, setSelectedTableId] = useState(tables[0]?.id || 'meja-1')
  const [tableCart, setTableCart] = useState([])
  const [selectedPromoId, setSelectedPromoId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [lastOrder, setLastOrder] = useState(null)

  const selectedTable = tables.find((t) => t.id === selectedTableId) || tables[0]

  const cartLines = useMemo(() => {
    return tableCart
      .map((entry) => {
        const product = products.find((p) => p.id === entry.productId)
        if (!product) return null
        return { product, qty: entry.qty, lineTotal: product.price * entry.qty }
      })
      .filter(Boolean)
  }, [tableCart, products])

  const subtotal = cartLines.reduce((sum, l) => sum + l.lineTotal, 0)
  const activePromo = promos.find((p) => p.id === selectedPromoId && p.active)
  let promoDiscount = 0
  if (activePromo && subtotal >= (activePromo.min_purchase || 0)) {
    promoDiscount =
      activePromo.type === 'percent'
        ? Math.round((subtotal * activePromo.value) / 100)
        : Math.min(subtotal, activePromo.value)
  }
  const total = cartLines.length > 0 ? Math.max(0, subtotal - promoDiscount) + SERVICE_FEE : 0

  function addItem(productId) {
    const product = products.find((p) => p.id === productId)
    if (!product || product.stock <= 0) return
    setTableCart((prev) => {
      const existing = prev.find((r) => r.productId === productId)
      if (existing && existing.qty >= product.stock) return prev
      return existing
        ? prev.map((r) => (r.productId === productId ? { ...r, qty: r.qty + 1 } : r))
        : [...prev, { productId, qty: 1 }]
    })
  }

  function updateQty(productId, delta) {
    const product = products.find((p) => p.id === productId)
    if (!product) return
    setTableCart((prev) =>
      prev
        .map((r) =>
          r.productId === productId
            ? { ...r, qty: Math.min(product.stock, Math.max(0, r.qty + delta)) }
            : r
        )
        .filter((r) => r.qty > 0)
    )
  }

  function submitOrder() {
    if (cartLines.length === 0 || !selectedTable) return
    const result = onTableOrder({
      tableNumber: selectedTable.number,
      tableId: selectedTable.id,
      lines: cartLines,
      promo: activePromo || null,
      promoDiscount,
      serviceFee: SERVICE_FEE,
      total,
      customerName: customerName.trim() || `Tamu ${selectedTable.label}`,
    })
    setLastOrder(result)
    setTableCart([])
    setSelectedPromoId('')
    setCustomerName('')
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.dashHead}>
        <div>
          <h3 className={styles.panelTitle}>On the Table (QR Meja)</h3>
          <p className={styles.panelSub}>
            Pilih meja untuk simulasi pelanggan scan QR, pesan menu, dan bayar langsung.
          </p>
        </div>
        <span className={styles.liveBadge}>
          <QrCode size={14} aria-hidden="true" />
          {tables.length} meja aktif
        </span>
      </div>

      {lastOrder && (
        <div className={styles.savedBanner} role="status" style={{ marginBottom: '1rem' }}>
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>
            Pesanan <strong>Meja {lastOrder.tableNumber}</strong> ({lastOrder.queueNo}) berhasil dikirim ke Dapur!
          </span>
          <div style={{ display: 'flex', gap: '0.5rem', marginLeft: 'auto' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onGoTo('dapur')}>
              Lihat Dapur
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLastOrder(null)}>
              Tutup
            </button>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
        <section className={styles.card}>
          <h4 className={styles.cardTitle}>1. Pilih Meja</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '0.6rem', marginBottom: '1rem' }}>
            {tables.map((t) => {
              const isSelected = t.id === selectedTableId
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTableId(t.id)}
                  className={isSelected ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', padding: '0.6rem', height: 'auto' }}
                >
                  <strong>{t.label}</strong>
                  <small style={{ opacity: 0.85, fontSize: '0.72rem' }}>
                    {t.seats} kursi · {t.status === 'occupied' ? 'Terisi' : 'Tersedia'}
                  </small>
                </button>
              )
            })}
          </div>

          <div style={{ padding: '0.85rem', borderRadius: '0.75rem', border: '1px dashed var(--border, #cbd5e1)', display: 'flex', alignItems: 'center', gap: '0.85rem', background: 'var(--bg-subtle, #f8fafc)' }}>
            <div style={{ width: 56, height: 56, borderRadius: '0.5rem', background: '#fff', display: 'grid', placeItems: 'center', border: '1px solid #e2e8f0', flexShrink: 0 }}>
              <QrCode size={32} aria-hidden="true" />
            </div>
            <div style={{ fontSize: '0.82rem' }}>
              <strong>QR {selectedTable?.label}</strong>
              <p style={{ margin: '0.15rem 0 0', color: 'var(--text-muted, #64748b)' }}>
                Pelanggan scan QR ini untuk membuka menu meja tanpa aplikasi tambahan.
              </p>
            </div>
          </div>

          <h4 className={styles.cardTitle} style={{ marginTop: '1.1rem' }}>2. Pilih Menu ({selectedTable?.label})</h4>
          <div style={{ display: 'grid', gap: '0.45rem', maxHeight: 260, overflowY: 'auto' }}>
            {products.map((p) => (
              <div
                key={p.id}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.45rem 0.6rem', borderRadius: '0.5rem', border: '1px solid var(--border, #e2e8f0)' }}
              >
                <div>
                  <span style={{ marginRight: '0.4rem' }}>{p.emoji}</span>
                  <strong style={{ fontSize: '0.86rem' }}>{p.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
                    {formatRupiah(p.price)} · Stok {p.stock}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={p.stock <= 0}
                  onClick={() => addItem(p.id)}
                >
                  + Tambah
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.card}>
          <h4 className={styles.cardTitle} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <ShoppingBag size={16} aria-hidden="true" />
            Keranjang {selectedTable?.label}
          </h4>

          {cartLines.length === 0 ? (
            <div className={styles.emptyState} style={{ padding: '2rem 1rem' }}>
              <UtensilsCrossed size={24} aria-hidden="true" />
              <p>Keranjang meja masih kosong</p>
              <span>Tambahkan menu di sebelah kiri untuk simulasi pesanan meja.</span>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.5rem' }}>
                {cartLines.map(({ product, qty, lineTotal }) => (
                  <li key={product.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.88rem' }}>
                    <div>
                      <strong>{product.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
                        {formatRupiah(product.price)} × {qty}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <button type="button" className="qty-btn" onClick={() => updateQty(product.id, -1)}>-</button>
                      <span>{qty}</span>
                      <button type="button" className="qty-btn" onClick={() => updateQty(product.id, 1)}>+</button>
                      <strong style={{ minWidth: 72, textAlign: 'right' }}>{formatRupiah(lineTotal)}</strong>
                    </div>
                  </li>
                ))}
              </ul>

              <div>
                <label className="label" htmlFor="table-customer-name" style={{ fontSize: '0.8rem' }}>
                  Nama pemesan
                </label>
                <input
                  id="table-customer-name"
                  type="text"
                  className="input"
                  placeholder={`Tamu ${selectedTable?.label}`}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem', padding: '0.4rem 0.6rem' }}
                />
              </div>

              <div>
                <label className="label" htmlFor="table-promo-select" style={{ fontSize: '0.8rem' }}>
                  Promo Meja
                </label>
                <select
                  id="table-promo-select"
                  className="input"
                  value={selectedPromoId}
                  onChange={(e) => setSelectedPromoId(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem', padding: '0.4rem 0.6rem' }}
                >
                  <option value="">Tanpa promo</option>
                  {promos.filter((p) => p.active).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pos-summary">
                <div className="pos-summary-row">
                  <span>Subtotal</span>
                  <strong>{formatRupiah(subtotal)}</strong>
                </div>
                {promoDiscount > 0 && (
                  <div className="pos-summary-row" style={{ color: 'var(--success, #16a34a)' }}>
                    <span>Diskon Promo</span>
                    <strong>-{formatRupiah(promoDiscount)}</strong>
                  </div>
                )}
                <div className="pos-summary-row">
                  <span>Service Fee</span>
                  <strong>{formatRupiah(SERVICE_FEE)}</strong>
                </div>
                <div className="pos-summary-row pos-summary-total">
                  <span>Total Bayar (QRIS)</span>
                  <strong>{formatRupiah(total)}</strong>
                </div>
              </div>

              <button type="button" className="btn btn-primary" onClick={submitOrder}>
                <Sparkles size={16} aria-hidden="true" />
                Bayar &amp; Kirim ke Dapur
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
