'use client'

import { useMemo, useState } from 'react'
import {
  Banknote,
  CheckCircle2,
  QrCode,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react'
import { formatRupiah } from '@/lib/format'
import { DEMO_CATEGORIES } from './demoData'
import { quickCashAmounts } from './demoUtils'
import styles from './demo.module.css'

const ALL_CATEGORY = 'Semua'

/**
 * Layar kasir demo: pilih produk, atur jumlah, pilih pembayaran, lalu bayar.
 * Semua aksi mengubah state di DemoApp; komponen ini hanya menampilkan.
 */
export default function DemoPos({
  products,
  lines,
  total,
  itemCount,
  method,
  cashInput,
  cashReceived,
  canPay,
  lastSaved,
  onAdd,
  onSetQty,
  onRemove,
  onMethodChange,
  onCashChange,
  onPay,
  onDismissSaved,
  onGoTo,
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(ALL_CATEGORY)

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return products.filter((product) => {
      const matchCategory = category === ALL_CATEGORY || product.category === category
      const matchQuery =
        !needle ||
        product.name.toLowerCase().includes(needle) ||
        product.category.toLowerCase().includes(needle)
      return matchCategory && matchQuery
    })
  }, [products, query, category])

  const groups = DEMO_CATEGORIES.map((name) => ({
    name,
    items: visibleProducts.filter((product) => product.category === name),
  })).filter((group) => group.items.length > 0)

  const quickAmounts = quickCashAmounts(total)

  return (
    <div className={styles.pos}>
      <section className={styles.catalog} aria-label="Daftar menu demo">
        <div className={styles.catalogHead}>
          <div>
            <h3 className={styles.panelTitle}>Pilih Menu</h3>
            <p className={styles.panelSub}>Ketuk produk untuk menambahkannya ke keranjang.</p>
          </div>
          <span className={styles.catalogCount}>{visibleProducts.length} produk</span>
        </div>

        <div className="pos-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari menu atau kategori…"
            aria-label="Cari produk demo"
          />
          {query && (
            <button
              type="button"
              className="pos-search-clear"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian"
            >
              ×
            </button>
          )}
        </div>

        <div className={styles.pills} role="group" aria-label="Filter kategori produk">
          {[ALL_CATEGORY, ...DEMO_CATEGORIES].map((name) => (
            <button
              key={name}
              type="button"
              className={`${styles.pill} ${category === name ? styles.pillActive : ''}`}
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))}
        </div>

        {groups.length === 0 ? (
          <div className={styles.emptyState}>
            <Search size={24} aria-hidden="true" />
            <p>Menu tidak ditemukan.</p>
            <span>Coba kata kunci lain atau pilih kategori Semua.</span>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.name} className="pos-category">
              <h4 className="pos-category-title">
                {group.name}
                <span className="pos-category-count">{group.items.length}</span>
              </h4>
              <div className="pos-grid">
                {group.items.map((product) => {
                  const inCart = lines.find((line) => line.product.id === product.id)?.qty ?? 0
                  const soldOut = product.stock <= 0
                  const maxed = !soldOut && inCart >= product.stock
                  return (
                    <button
                      key={product.id}
                      type="button"
                      className="pos-product"
                      onClick={() => onAdd(product.id)}
                      disabled={soldOut || maxed}
                      aria-pressed={inCart > 0}
                      aria-label={`${product.name}, ${formatRupiah(product.price)}, stok ${product.stock}${
                        inCart > 0 ? `, ${inCart} di keranjang` : ''
                      }`}
                    >
                      <span className="pos-product-img-wrap" aria-hidden="true">
                        <span className={styles.productEmoji} data-category={product.category}>
                          {product.emoji}
                        </span>
                      </span>
                      <span className="pos-product-title">{product.name}</span>
                      <span className="pos-product-price">{formatRupiah(product.price)}</span>
                      {soldOut ? (
                        <span className={styles.soldOut}>Stok habis</span>
                      ) : maxed ? (
                        <span className={styles.soldOut}>Jumlah maksimal</span>
                      ) : product.stock <= 10 ? (
                        <span className="pos-product-stock">Sisa {product.stock}</span>
                      ) : null}
                      {inCart > 0 && (
                        <span className={`pos-badge ${styles.cardBadge}`} aria-hidden="true">
                          {inCart}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))
        )}
      </section>

      <aside className={styles.cartCard} aria-label="Keranjang dan pembayaran">
        <div className={styles.cartHead}>
          <h3 className={styles.panelTitle}>Keranjang</h3>
          <span className={styles.cartCount}>{itemCount} item</span>
        </div>

        {lines.length === 0 ? (
          <div className={styles.emptyState}>
            <ShoppingCart size={26} aria-hidden="true" />
            <p>Keranjang masih kosong.</p>
            <span>Pilih menu di sebelah kiri untuk mulai bertransaksi.</span>
          </div>
        ) : (
          <ul className={styles.cartList}>
            {lines.map(({ product, qty, lineTotal }) => (
              <li key={product.id} className="pos-line">
                <div className="pos-line-head">
                  <span className="pos-line-name">{product.name}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onRemove(product.id)}
                    aria-label={`Hapus ${product.name} dari keranjang`}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
                <div className={styles.lineBottom}>
                  <span className={styles.unitPrice}>{formatRupiah(product.price)}</span>
                  <div className="qty-stepper">
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => onSetQty(product.id, qty - 1)}
                      disabled={qty <= 1}
                      aria-label={`Kurangi jumlah ${product.name}`}
                    >
                      −
                    </button>
                    <input
                      className="qty-input"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={product.stock}
                      value={qty}
                      onChange={(event) => {
                        const parsed = parseInt(event.target.value, 10)
                        if (Number.isFinite(parsed)) onSetQty(product.id, parsed)
                      }}
                      aria-label={`Jumlah ${product.name}`}
                    />
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => onSetQty(product.id, qty + 1)}
                      disabled={qty >= product.stock}
                      aria-label={`Tambah jumlah ${product.name}`}
                    >
                      +
                    </button>
                  </div>
                  <strong className={styles.lineTotal}>{formatRupiah(lineTotal)}</strong>
                </div>
              </li>
            ))}
          </ul>
        )}

        {lines.length > 0 && (
          <>
            <div className="pos-summary">
              <div className="pos-summary-row">
                <span>Subtotal ({itemCount} item)</span>
                <strong>{formatRupiah(total)}</strong>
              </div>
              <div className="pos-summary-row pos-summary-total">
                <span>Total</span>
                <strong>{formatRupiah(total)}</strong>
              </div>
            </div>

            <div className={styles.methodToggle} role="group" aria-label="Metode pembayaran">
              <button
                type="button"
                className={`${styles.methodBtn} ${method === 'CASH' ? styles.methodActive : ''}`}
                aria-pressed={method === 'CASH'}
                onClick={() => onMethodChange('CASH')}
              >
                <Banknote size={17} aria-hidden="true" />
                Tunai
              </button>
              <button
                type="button"
                className={`${styles.methodBtn} ${method === 'QRIS/TF' ? styles.methodActive : ''}`}
                aria-pressed={method === 'QRIS/TF'}
                onClick={() => onMethodChange('QRIS/TF')}
              >
                <QrCode size={17} aria-hidden="true" />
                QRIS / Transfer
              </button>
            </div>

            {method === 'CASH' ? (
              <div className={styles.cashBox}>
                <label className="label" htmlFor="demo-cash-input">
                  Uang diterima
                </label>
                <div className={styles.cashInputRow}>
                  <span aria-hidden="true">Rp</span>
                  <input
                    id="demo-cash-input"
                    className={styles.cashInput}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    value={cashInput ? Number(cashInput).toLocaleString('id-ID') : ''}
                    onChange={(event) =>
                      onCashChange(event.target.value.replace(/\D/g, '').slice(0, 12))
                    }
                  />
                </div>
                <div className="quick-cash" role="group" aria-label="Nominal uang cepat">
                  {quickAmounts.map((amount, index) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => onCashChange(String(amount))}
                    >
                      {index === 0 ? 'Uang pas' : formatRupiah(amount)}
                    </button>
                  ))}
                </div>
                <p className={styles.changeLine} aria-live="polite">
                  {cashReceived >= total ? (
                    <>
                      Kembalian <strong>{formatRupiah(cashReceived - total)}</strong>
                    </>
                  ) : cashReceived > 0 ? (
                    <span className={styles.changeShort}>
                      Kurang <strong>{formatRupiah(total - cashReceived)}</strong>
                    </span>
                  ) : (
                    'Isi uang yang diterima atau pilih nominal cepat.'
                  )}
                </p>
              </div>
            ) : (
              <div className={`alert alert-info ${styles.qrisNote}`}>
                <QrCode size={18} aria-hidden="true" />
                <span>
                  Mode simulasi: pembayaran QRIS langsung dianggap lunas. Di aplikasi asli,
                  pelanggan membayar lewat Xendit dan statusnya dikonfirmasi server.
                </span>
              </div>
            )}
          </>
        )}

        <button
          type="button"
          className="btn btn-primary pos-submit-btn"
          disabled={!canPay}
          onClick={onPay}
        >
          <Receipt size={18} aria-hidden="true" />
          {lines.length === 0
            ? 'Pilih produk untuk mulai'
            : canPay
              ? `Bayar & Lihat Struk · ${formatRupiah(total)}`
              : 'Uang diterima belum cukup'}
        </button>

        {lastSaved && lastSaved.no && (
          <div className={styles.savedNote} role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <div className={styles.savedBody}>
              <strong>{lastSaved.no} tercatat di demo</strong>
              <span>Antrean dapur {lastSaved.queueNo}</span>
              <div className={styles.savedActions}>
                <button
                  type="button"
                  className={styles.textLink}
                  onClick={() => onGoTo('dashboard')}
                >
                  Lihat Dashboard
                </button>
                <button
                  type="button"
                  className={styles.textLink}
                  onClick={() => onGoTo('dapur')}
                >
                  Lihat Dapur
                </button>
              </div>
            </div>
            <button
              type="button"
              className={styles.dismissBtn}
              onClick={onDismissSaved}
              aria-label="Tutup pemberitahuan transaksi"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
