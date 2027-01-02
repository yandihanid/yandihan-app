'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import {
  ChefHat,
  LayoutDashboard,
  QrCode,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { formatRupiah } from '@/lib/format'
import DemoPos from './DemoPos'
import DemoDashboard from './DemoDashboard'
import DemoKitchen from './DemoKitchen'
import DemoTable from './DemoTable'
import {
  DEMO_STORE,
  INITIAL_CUSTOMERS,
  INITIAL_PRODUCTS,
  INITIAL_PROMOS,
  INITIAL_TABLES,
  INITIAL_TRANSACTIONS,
  INITIAL_TICKETS,
  INITIAL_TX_SEQ,
  INITIAL_QUEUE_SEQ,
} from './demoData'
import {
  buildTransactionId,
  cartLines,
  cartTotal,
  checkoutTotals,
  formatDemoClock,
} from './demoUtils'
import { ToastProvider } from '@/components/ui/Toast'
import styles from './demo.module.css'

const TABS = [
  { id: 'kasir', label: 'Kasir', url: 'demo.yandihan.my.id/kasir', icon: ShoppingCart },
  { id: 'meja', label: 'On the Table', url: 'demo.yandihan.my.id/meja', icon: QrCode },
  { id: 'dashboard', label: 'Dashboard', url: 'demo.yandihan.my.id/dashboard', icon: LayoutDashboard },
  { id: 'dapur', label: 'Dapur', url: 'demo.yandihan.my.id/dapur', icon: ChefHat },
]

export default function DemoApp() {
  const [tab, setTab] = useState('kasir')
  const [products, setProducts] = useState(INITIAL_PRODUCTS)
  const [cart, setCart] = useState([])
  const [method, setMethod] = useState('CASH')
  const [cashInput, setCashInput] = useState('')
  const [transactions, setTransactions] = useState(INITIAL_TRANSACTIONS)
  const [tickets, setTickets] = useState(INITIAL_TICKETS)
  const [promos, setPromos] = useState(INITIAL_PROMOS)
  const [customers, setCustomers] = useState(INITIAL_CUSTOMERS)
  const [tables, setTables] = useState(INITIAL_TABLES)
  const [selectedPromoId, setSelectedPromoId] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [applyLoyalty, setApplyLoyalty] = useState(false)
  const [buyerName, setBuyerName] = useState('')
  const [txSeq, setTxSeq] = useState(INITIAL_TX_SEQ)
  const [queueSeq, setQueueSeq] = useState(INITIAL_QUEUE_SEQ)
  const [receipt, setReceipt] = useState(null)
  const [lastSaved, setLastSaved] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const tabRefs = useRef([])

  const lines = useMemo(() => cartLines(cart, products), [cart, products])
  const selectedPromo = useMemo(
    () => promos.find((p) => p.id === selectedPromoId && p.active) || null,
    [promos, selectedPromoId]
  )
  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  )
  const totals = useMemo(() => {
    const subtotal = cartTotal(lines)
    let promoDiscount = 0
    if (selectedPromo && subtotal >= (selectedPromo.min_purchase || 0)) {
      promoDiscount =
        selectedPromo.type === 'percent'
          ? Math.round((subtotal * selectedPromo.value) / 100)
          : Math.min(subtotal, selectedPromo.value)
    }
    const loyaltyEligible = selectedCustomer && selectedCustomer.visits >= (DEMO_STORE.visit_threshold || 5)
    const loyaltyDiscountPercent = applyLoyalty && loyaltyEligible ? DEMO_STORE.discount_percent || 10 : 0
    const afterPromo = Math.max(0, subtotal - promoDiscount)
    const loyaltyDiscountAmount = Math.round((afterPromo * loyaltyDiscountPercent) / 100)
    const total = Math.max(0, afterPromo - loyaltyDiscountAmount)
    return { subtotal, promoDiscount, loyaltyDiscountPercent, loyaltyDiscountAmount, total }
  }, [lines, selectedPromo, selectedCustomer, applyLoyalty])

  const total = totals.total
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

    const txNo = buildTransactionId(txSeq)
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
        status: 'pending',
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
    setReceipt({ ...tx, cashier: DEMO_STORE.cashier, queueNo, buyerName: buyerName.trim() || selectedCustomer?.name || null })
    setLastSaved({ no: txNo, queueNo, total })
    if (selectedCustomer) {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomer.id
            ? { ...c, visits: c.visits + 1, total_spent: c.total_spent + total, last_visit: 'Baru saja' }
            : c
        )
      )
    }
    setCart([])
    setCashInput('')
    setSelectedPromoId('')
    setSelectedCustomerId('')
    setApplyLoyalty(false)
    setBuyerName('')
    setTxSeq((value) => value + 1)
    setQueueSeq((value) => value + 1)
    setAnnouncement(`Transaksi ${txNo} tercatat di demo dan masuk antrean dapur ${queueNo}.`)
  }

  function handleTableOrder({ tableNumber, tableId, lines: orderLines, total: orderTotal, customerName }) {
    const txNo = buildTransactionId(txSeq)
    const queueNo = `A-${String(queueSeq).padStart(3, '0')}`
    const time = formatDemoClock()
    const items = orderLines.map(({ product, qty }) => ({
      productId: product.id,
      name: product.name,
      category: product.category,
      price: product.price,
      qty,
    }))
    const tx = {
      id: txNo,
      time,
      method: 'QRIS/TF',
      status: 'paid',
      items,
      total: orderTotal,
      cashReceived: orderTotal,
      change: 0,
      table_number: tableNumber,
      customer_name: customerName,
    }
    setTransactions((prev) => [tx, ...prev])
    setTickets((prev) => [
      {
        id: `ticket-${txNo}`,
        queueNo,
        source: `Meja ${tableNumber}`,
        time,
        items: items.map(({ name, qty }) => ({ name, qty })),
        status: 'pending',
        isFresh: true,
      },
      ...prev,
    ])
    setProducts((prev) =>
      prev.map((product) => {
        const line = orderLines.find((row) => row.product.id === product.id)
        if (!line) return product
        return { ...product, stock: Math.max(0, product.stock - line.qty) }
      })
    )
    setTables((prev) =>
      prev.map((t) => (t.id === tableId ? { ...t, status: 'occupied' } : t))
    )
    setTxSeq((value) => value + 1)
    setQueueSeq((value) => value + 1)
    setAnnouncement(`Pesanan Meja ${tableNumber} (${queueNo}) masuk ke antrean dapur.`)
    return { txNo, queueNo, tableNumber }
  }

  const handleAdjustStock = useCallback((productId, delta) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, stock: Math.max(0, p.stock + delta) } : p))
    )
  }, [])

  const handleAddProduct = useCallback(({ name, price, stock }) => {
    setProducts((prev) => [
      ...prev,
      {
        id: `prod-${Date.now()}`,
        name,
        category: 'Makanan',
        price,
        stock,
        emoji: '🍽️',
      },
    ])
  }, [])

  const handleTogglePromo = useCallback((promoId) => {
    setPromos((prev) => prev.map((p) => (p.id === promoId ? { ...p, active: !p.active } : p)))
  }, [])

  const handleAddPromo = useCallback(({ name, value }) => {
    setPromos((prev) => [
      ...prev,
      {
        id: `promo-${Date.now()}`,
        name,
        type: 'percent',
        value,
        min_purchase: 20000,
        active: true,
        usage_count: 0,
      },
    ])
  }, [])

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
    setProducts(INITIAL_PRODUCTS.map((p) => ({ ...p })))
    setTransactions([...INITIAL_TRANSACTIONS])
    setTickets([...INITIAL_TICKETS])
    setPromos(INITIAL_PROMOS.map((p) => ({ ...p })))
    setCustomers(INITIAL_CUSTOMERS.map((c) => ({ ...c })))
    setTables(INITIAL_TABLES.map((t) => ({ ...t })))
    setCart([])
    setMethod('CASH')
    setCashInput('')
    setSelectedPromoId('')
    setSelectedCustomerId('')
    setApplyLoyalty(false)
    setBuyerName('')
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
    <ToastProvider>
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
          {TABS.map(({ id, label, icon: Icon }, index) => (
            <button
              key={id}
              ref={el => tabRefs.current[index] = el}
              type="button"
              role="tab"
              id={`demo-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`demo-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className={`${styles.tab} ${tab === id ? styles.tabActive : ''}`}
              onClick={() => setTab(id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
              {id === 'dapur' && <span className={styles.tabSuffix}> (KDS)</span>}
              {pendingTickets > 0 && (
                <span className={styles.tabCount}>{pendingTickets}</span>
              )}
            </button>
          ))}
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
              subtotal={totals.subtotal}
              promoDiscount={totals.promoDiscount}
              loyaltyDiscountAmount={totals.loyaltyDiscountAmount}
              loyaltyDiscountPercent={totals.loyaltyDiscountPercent}
              itemCount={itemCount}
              method={method}
              cashInput={cashInput}
              cashReceived={cashReceived}
              canPay={canPay}
              lastSaved={lastSaved}
              promos={promos}
              selectedPromoId={selectedPromoId}
              onPromoChange={setSelectedPromoId}
              customers={customers}
              selectedCustomerId={selectedCustomerId}
              onCustomerChange={(id) => {
                setSelectedCustomerId(id)
                setApplyLoyalty(Boolean(id))
              }}
              applyLoyalty={applyLoyalty}
              onToggleLoyalty={setApplyLoyalty}
              buyerName={buyerName}
              onBuyerNameChange={setBuyerName}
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
          {tab === 'meja' && (
            <DemoTable
              tables={tables}
              products={products}
              promos={promos}
              onTableOrder={handleTableOrder}
              onGoTo={setTab}
            />
          )}
          {tab === 'dashboard' && (
            <DemoDashboard
              storeName={DEMO_STORE.name}
              transactions={transactions}
              products={products}
              tickets={tickets}
              promos={promos}
              customers={customers}
              onAdjustStock={handleAdjustStock}
              onAddProduct={handleAddProduct}
              onTogglePromo={handleTogglePromo}
              onAddPromo={handleAddPromo}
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
        />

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
                  <small>{formatRupiah(row.price * row.qty)}</small>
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
      </div>
    </ToastProvider>
  )
}
