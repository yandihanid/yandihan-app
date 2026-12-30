'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import {
  ChefHat,
  LayoutDashboard,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { formatRupiah } from '@/lib/format'
import DemoPos from './DemoPos'
import DemoDashboard from './DemoDashboard'
import DemoKitchen from './DemoKitchen'
import {
  DEMO_STORE,
  INITIAL_PRODUCTS,
  INITIAL_QUEUE_SEQ,
  INITIAL_TICKETS,
  INITIAL_TRANSACTIONS,
  INITIAL_TX_SEQ,
} from './demoData'
import { cartLines, cartTotal, formatDemoClock } from './demoUtils'
import styles from './demo.module.css'

const TABS = [
  { id: 'kasir', label: 'Kasir', url: 'demo.yandihan.my.id/kasir', icon: ShoppingCart },
  { id: 'dashboard', label: 'Dashboard', url: 'demo.yandihan.my.id/dashboard', icon: LayoutDashboard },
  { id: 'dapur', label: 'Dapur', url: 'demo.yandihan.my.id/dapur', icon: ChefHat },
]

const initialProducts = () => INITIAL_PRODUCTS.map((product) => ({ ...product }))
const initialTransactions = () =>
  INITIAL_TRANSACTIONS.map((tx) => ({ ...tx, items: tx.items.map((row) => ({ ...row })) }))
const initialTickets = () =>
  INITIAL_TICKETS.map((ticket) => ({ ...ticket, items: ticket.items.map((row) => ({ ...row })) }))

/**
 * Wadah simulasi interaktif.
 *
 * Seluruh state hidup di komponen ini supaya ketiga layar berbagi data yang
 * sama: transaksi yang dibayar di Kasir langsung muncul di Dashboard dan
 * mengirim tiket ke Dapur. Tidak ada fetch, localStorage, atau Supabase di
 * sini -- muat ulang halaman berarti data kembali ke contoh awal.
 */
export default function DemoApp() {
  const [tab, setTab] = useState('kasir')
  const [products, setProducts] = useState(initialProducts)
  const [cart, setCart] = useState([])
  const [method, setMethod] = useState('CASH')
  const [cashInput, setCashInput] = useState('')
  const [transactions, setTransactions] = useState(initialTransactions)
  const [tickets, setTickets] = useState(initialTickets)
  const [txSeq, setTxSeq] = useState(INITIAL_TX_SEQ)
  const [queueSeq, setQueueSeq] = useState(INITIAL_QUEUE_SEQ)
  const [receipt, setReceipt] = useState(null)
  const [lastSaved, setLastSaved] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const tabRefs = useRef([])

  const lines = useMemo(() => cartLines(cart, products), [cart, products])
  const total = cartTotal(lines)
  const itemCount = lines.reduce((sum, line) => sum + line.qty, 0)
  const cashReceived = Number(cashInput) || 0
  const pendingTickets = tickets.filter((ticket) => ticket.status !== 'done').length
  const activeTab = TABS.find((item) => item.id === tab) ?? TABS[0]

  const canPay = lines.length > 0 && (method !== 'CASH' || cashReceived >= total)

  const addProduct = useCallback(
    (productId) => {
      const product = products.find((row) => row.id === productId)
      if (!product || product.stock <= 0) return
      setCart((prev) => {
        const existing = prev.find((row) => row.productId === productId)
        if (existing && existing.qty >= product.stock) return prev
        return existing
          ? prev.map((row) =>
              row.productId === productId ? { ...row, qty: row.qty + 1 } : row
            )
          : [...prev, { productId, qty: 1 }]
      })
    },
    [products]
  )

  const setQty = useCallback(
    (productId, qty) => {
      const product = products.find((row) => row.id === productId)
      if (!product) return
      const nextQty = Math.max(0, Math.min(qty, product.stock))
      setCart((prev) =>
        nextQty === 0
          ? prev.filter((row) => row.productId !== productId)
          : prev.map((row) => (row.productId === productId ? { ...row, qty: nextQty } : row))
      )
    },
    [products]
  )

  const removeProduct = useCallback((productId) => {
    setCart((prev) => prev.filter((row) => row.productId !== productId))
  }, [])

  const closeReceipt = useCallback(() => setReceipt(null), [])

  function handlePay() {
    if (!canPay) return

    const txNo = `DEMO-${String(txSeq).padStart(3, '0')}`
    const queueNo = `A-${String(queueSeq).padStart(3, '0')}`
    const time = formatDemoClock()
    const items = lines.map(({ product, qty }) => ({
      productId: product.id,
      name: product.name,
      category: product.category,
      price: product.price,
      qty,
    }))
    const paid = method === 'CASH' ? cashReceived : total
    const tx = {
      id: txNo,
      time,
      method,
      status: 'paid',
      items,
      total,
      cashReceived: paid,
      change: method === 'CASH' ? paid - total : 0,
    }

    setTransactions((prev) => [tx, ...prev])
    setTickets((prev) => [
      {
        id: `ticket-${txNo}`,
        queueNo,
        source: 'Kasir',
        time,
        items: items.map(({ name, qty }) => ({ name, qty })),
        status: 'new',
        isFresh: true,
      },
      ...prev,
    ])
    setProducts((prev) =>
      prev.map((product) => {
        const line = lines.find((row) => row.product.id === product.id)
        if (!line) return product
        return { ...product, stock: Math.max(0, product.stock - line.qty) }
      })
    )
    setReceipt({ ...tx, cashier: DEMO_STORE.cashier, queueNo })
    setLastSaved({ no: txNo, queueNo, total })
    setCart([])
    setCashInput('')
    setTxSeq((value) => value + 1)
    setQueueSeq((value) => value + 1)
    setAnnouncement(`Transaksi ${txNo} tercatat di demo dan masuk antrean dapur ${queueNo}.`)
  }

  const markTicketDone = useCallback((ticketId) => {
    setTickets((prev) =>
      prev.map((ticket) =>
        ticket.id === ticketId
          ? { ...ticket, status: 'done', isFresh: false }
          : ticket
      )
    )
    const ticket = tickets.find((row) => row.id === ticketId)
    if (ticket) setAnnouncement(`Pesanan ${ticket.queueNo} ditandai selesai.`)
  }, [tickets])

  function resetDemo() {
    setProducts(initialProducts())
    setTransactions(initialTransactions())
    setTickets(initialTickets())
    setCart([])
    setMethod('CASH')
    setCashInput('')
    setTxSeq(INITIAL_TX_SEQ)
    setQueueSeq(INITIAL_QUEUE_SEQ)
    setReceipt(null)
    setLastSaved(null)
    setAnnouncement('Demo dikembalikan ke data contoh awal.')
  }

  function handleTabKeyDown(event, index) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const nextIndex = (index + direction + TABS.length) % TABS.length
    setTab(TABS[nextIndex].id)
    tabRefs.current[nextIndex]?.focus()
  }

  return (
    <div className={styles.shell} id="demo-aplikasi">
      <div className={styles.topbar}>
        <div className={styles.browserChrome} aria-hidden="true">
          <span className={styles.dotRed} />
          <span className={styles.dotAmber} />
          <span className={styles.dotGreen} />
        </div>
        <div className={styles.address}>
          <ShieldCheck size={14} aria-hidden="true" />
          <span>{activeTab.url}</span>
        </div>
        <button
          type="button"
          className={`btn btn-secondary btn-sm ${styles.resetBtn}`}
          onClick={resetDemo}
        >
          <RotateCcw size={15} aria-hidden="true" />
          Reset Demo
        </button>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Layar demo aplikasi">
        {TABS.map(({ id, label, icon: Icon }, index) => {
          const active = tab === id
          return (
            <button
              key={id}
              ref={(element) => {
                tabRefs.current[index] = element
              }}
              type="button"
              role="tab"
              id={`demo-tab-${id}`}
              aria-selected={active}
              aria-controls={`demo-panel-${id}`}
              tabIndex={active ? 0 : -1}
              className={`${styles.tab} ${active ? styles.tabActive : ''}`}
              onClick={() => setTab(id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
              {id === 'dapur' && <span className={styles.tabSuffix}> (KDS)</span>}
              {id === 'dapur' && pendingTickets > 0 && (
                <span className={styles.tabCount}>{pendingTickets}</span>
              )}
            </button>
          )
        })}
      </div>

      <div
        className={styles.panel}
        role="tabpanel"
        id={`demo-panel-${tab}`}
        aria-labelledby={`demo-tab-${tab}`}
      >
        {tab === 'kasir' && (
          <DemoPos
            products={products}
            lines={lines}
            total={total}
            itemCount={itemCount}
            method={method}
            cashInput={cashInput}
            cashReceived={cashReceived}
            canPay={canPay}
            lastSaved={lastSaved}
            onAdd={addProduct}
            onSetQty={setQty}
            onRemove={removeProduct}
            onMethodChange={setMethod}
            onCashChange={setCashInput}
            onPay={handlePay}
            onDismissSaved={() => setLastSaved(null)}
            onGoTo={setTab}
          />
        )}
        {tab === 'dashboard' && (
          <DemoDashboard
            storeName={DEMO_STORE.name}
            transactions={transactions}
            products={products}
            tickets={tickets}
          />
        )}
        {tab === 'dapur' && (
          <DemoKitchen
            tickets={tickets}
            onDone={markTicketDone}
            onGoTo={setTab}
          />
        )}
      </div>

      <p className={styles.disclaimer}>
        Semua data di atas adalah simulasi dan hanya tersimpan di memori browser ini.
        Muat ulang halaman atau tekan Reset Demo untuk memulai lagi.
      </p>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <Modal
        open={Boolean(receipt)}
        onClose={closeReceipt}
        title="Struk pembayaran (demo)"
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                closeReceipt()
                setTab('dashboard')
              }}
            >
              Lihat Dashboard
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={closeReceipt}>
              Transaksi Baru
            </button>
          </>
        }
      >
        {receipt && (
          <div className={styles.receipt}>
            <div className={styles.receiptHead}>
              <strong>{DEMO_STORE.name}</strong>
              <span>{DEMO_STORE.address}</span>
              <span>Struk demo · {receipt.id}</span>
            </div>
            <div className={styles.receiptRow}>
              <span>Waktu</span>
              <span>{receipt.time} WIB</span>
            </div>
            <div className={styles.receiptRow}>
              <span>Kasir</span>
              <span>{receipt.cashier}</span>
            </div>
            <hr className={styles.receiptDivider} />
            {receipt.items.map((row) => (
              <div key={row.productId} className={styles.receiptItem}>
                <span>
                  {row.name}
                  <small> {row.qty} × {formatRupiah(row.price)}</small>
                </span>
                <strong>{formatRupiah(row.price * row.qty)}</strong>
              </div>
            ))}
            <hr className={styles.receiptDivider} />
            <div className={styles.receiptRow}>
              <span>Total</span>
              <strong>{formatRupiah(receipt.total)}</strong>
            </div>
            {receipt.method === 'CASH' ? (
              <>
                <div className={styles.receiptRow}>
                  <span>Tunai</span>
                  <span>{formatRupiah(receipt.cashReceived)}</span>
                </div>
                <div className={styles.receiptRow}>
                  <span>Kembali</span>
                  <span>{formatRupiah(receipt.change)}</span>
                </div>
              </>
            ) : (
              <div className={styles.receiptRow}>
                <span>Metode</span>
                <span>QRIS / Transfer (simulasi)</span>
              </div>
            )}
            <hr className={styles.receiptDivider} />
            <div className={styles.receiptRow}>
              <span>Antrean dapur</span>
              <strong>{receipt.queueNo}</strong>
            </div>
            <p className={styles.receiptFoot}>
              Struk simulasi — bukan bukti pembayaran yang sah.
            </p>
          </div>
        )}
      </Modal>
    </div>
  )
}
