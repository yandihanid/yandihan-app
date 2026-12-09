'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { compressImage, dataUrlToFile, readFileAsDataUrl } from './imageUtils'
import {
  dropReceiptBlob,
  enqueue,
  partitionQueue,
  readQueue,
  replaceQueue,
  serverQueue,
  storeReceiptBlob,
  subscribeQueue,
  syncCandidates,
  takeReceiptBlob,
  transitionAfterSync,
} from './offlineQueue'
import { formatDateTimeWib, formatRupiah, normalizePhone, parseRupiah } from '@/lib/format'
import { discountAmount } from '@/lib/loyalty'
import { promoDiscountForItems } from '@/lib/promo'
import { categoryOf, groupProductsByCategory } from '@/lib/catalog'

// Layar yang paling sering dipakai di produk ini, dan sebelumnya yang paling
// banyak rusaknya. Yang berubah di pass ini:
//
//   B1  Ada <input type="file"> sungguhan. Sebelumnya fileRef dan
//       handleFileChange ada di file ini tapi tidak terpasang ke elemen apa
//       pun, jadi penjualan QRIS/TF SELALU gagal (receipt_required default
//       true) tanpa pesan apa pun.
//   B2  Pesan (`message`) dirender. Sebelumnya di-set 8 kali dan tidak pernah
//       tampil: "Uang tidak cukup", "Stok tidak cukup", "Bukti wajib" -- semua
//       tidak terlihat, kasir hanya melihat tombol kembali dari "Mengirim...".
//   B3  Kembalian ditampilkan.
//   B4  Yang ditampilkan = yang ditagih. Dulu input Total menampilkan subtotal
//       sementara yang dikirim ke server nilai setelah diskon.
//   B5  Diskon 100% menghasilkan Rp 0, bukan harga penuh (dulu
//       `finalAmount || amount` -- 0 itu falsy).
//   B6  Diskon loyalitas digerbangi server, bukan prop yang berlaku ke semua
//       orang. Angka di layar hanya pratinjau dari /api/cashier/loyalty.
//   D6  Grid produk yang bisa ditap, stepper qty (bukan <select> 1-10), tombol
//       nominal cepat, target sentuh 44px, status offline, dan empty state.
//
// Payload ke server sekarang terstruktur: items = [{ product_id, qty, subs }].
// Server membaca harga dari products.price berdasarkan id (temuan C1) dan tidak
// pernah lagi mem-parse string tampilan untuk tahu apa yang terjual (C2).
//
// Produk dikelompokkan per kategori (bukan per jenis utama/sub-produk): kasir
// mencari "Es Teh" di antara ratusan tombol lebih cepat kalau menu tersusun
// per kategori, dan kolom pencarian menyaring nama produk sekaligus kategorinya.

const QUICK_CASH = [2000, 5000, 10000, 20000, 50000, 100000]
const RETRY_MS = 12000

let lineSeq = 0
const nextKey = () => {
  lineSeq += 1
  return `l${lineSeq}`
}

function subscribeOnline(callback) {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}

const getOnline = () => navigator.onLine
const getOnlineServer = () => true

export default function CashierForm({
  token,
  products = [],
  receiptRequired = true,
  requireCustomerName = false,
  loyaltyEnabled = false,
  visitThreshold = 5,
}) {
  const router = useRouter()
  const fileRef = useRef(null)
  const lastAttemptRef = useRef(0)
  const syncingRef = useRef(false)

  const [lines, setLines] = useState([])
  const [search, setSearch] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [cashReceived, setCashReceived] = useState('')
  const [buyerName, setBuyerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [selectedPromo, setSelectedPromo] = useState(null)
  const [promos, setPromos] = useState([])
  const [promosLoading, setPromosLoading] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const [message, setMessage] = useState(null)
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [retryVersion, setRetryVersion] = useState(0)

  // Hasil pratinjau loyalitas dari /api/cashier/loyalty. Disimpan bersama
  // nomor HP-nya supaya hasil untuk nomor lama tidak terpakai saat kasir
  // mengetik nomor lain (lihat `loyaltyFor` di bawah).
  const [loyalty, setLoyalty] = useState(null)

  // Nomor yang dipakai untuk lookup & payload. normalizePhone() mengembalikan
  // null untuk nomor yang belum valid, sehingga input setengah jadi tidak
  // pernah dikirim ke server.
  const phoneNormalized = useMemo(() => normalizePhone(customerPhone), [customerPhone])

  const isOnline = useSyncExternalStore(subscribeOnline, getOnline, getOnlineServer)
  const queue = useSyncExternalStore(
    subscribeQueue,
    useCallback(() => readQueue(token), [token]),
    serverQueue
  )

  // Antrean offline punya dua keadaan yang sangat berbeda bagi kasir:
  // masih menunggu terkirim, dan sudah ditolak server sehingga perlu
  // ditinjau kasir (mis. konflik stok). Keduanya tidak boleh tercampur.
  const { pending: pendingEntries, review: reviewEntries } = partitionQueue(queue)

  // Semua produk bisa langsung dijual. Klasifikasi produk utama / sub-produk
  // dihapus; yang mengelompokkan menu sekarang kategori (Makanan, Minuman,
  // ...), supaya kasir tidak perlu menggulir ratusan tombol untuk menemukan
  // satu menu.
  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return products
    return products.filter((product) => {
      const name = String(product?.name ?? '').toLowerCase()
      const category = categoryOf(product).toLowerCase()
      return name.includes(query) || category.includes(query)
    })
  }, [products, search])

  const productGroups = useMemo(
    () => groupProductsByCategory(visibleProducts),
    [visibleProducts]
  )

  const byId = useMemo(() => {
    const map = new Map()
    for (const product of products) map.set(product.id, product)
    return map
  }, [products])

  const priceOf = useCallback((id) => Number(byId.get(id)?.price) || 0, [byId])

  const subtotal = useMemo(() => {
    let sum = 0
    for (const line of lines) {
      sum += priceOf(line.productId) * line.qty
    }
    return Math.round(sum)
  }, [lines, priceOf])

  // Promo TIDAK terikat loyalty/pelanggan_enabled/PRO: promo produk adalah
  // fitur kasir tersendiri, jadi daftarnya dimuat selama online apa pun
  // status loyalitas toko. (Dulu fetch ini digate loyaltyEnabled sehingga
  // promo tidak pernah muncul di toko yang fitur Pelanggannya mati.)
  useEffect(() => {
    if (!isOnline) return
    const controller = new AbortController()
    fetch('/api/cashier/promos', {
      headers: { 'x-cashier-token': token },
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.promos) setPromos(data.promos)
      })
      .catch(() => {
        // Gagal mengambil promo tidak boleh menghalangi transaksi.
      })
    return () => controller.abort()
  }, [isOnline, token])

  // Hasil lookup loyalitas disimpan bersama nomornya, jadi kalau nomor di form
  // berubah hasil lama otomatis tidak terpakai. Tanpa ini perlu setLoyalty(null)
  // di dalam effect, yang memicu render berantai (dilarang react-hooks).
  const loyaltyFor = loyalty?.phone === phoneNormalized ? loyalty : null

  // Angka ini hanya PRATINJAU. Server menghitung ulang diskonnya sendiri di
  // submit endpoint, jadi memalsukan respons /api/cashier/loyalty tidak
  // menghasilkan potongan apa pun.
  const discountPercent = loyaltyFor?.eligible ? loyaltyFor.discountPercent : 0
  const discount = discountAmount(subtotal, discountPercent)
  const afterLoyalty = Math.max(0, subtotal - discount)

  // Estimasi promo (hanya pratinjau UI). Server menghitung ulang secara
  // atomik di submit_transaction() — angka ini hanya untuk menampilkan
  // total yang diharapkan kasir sebelum menekan tombol bayar.
  // Harga line datang dari katalog (priceOf), bukan line.price — state
  // keranjang hanya menyimpan {productId, qty}. Hitungan memakai helper
  // bersama lib/promo.js yang mencerminkan RPC submit_transaction().
  const promoDiscount = (() => {
    if (!selectedPromo || lines.length === 0) return 0
    const items = lines.map((line) => ({
      productId: line.productId,
      qty: line.qty,
      price: priceOf(line.productId),
    }))
    return promoDiscountForItems(selectedPromo, items, afterLoyalty)
  })()

  const total = Math.max(0, afterLoyalty - promoDiscount)
  const received = paymentMethod === 'CASH' ? parseRupiah(cashReceived) : null
  const change = received != null && received >= total ? received - total : null
  const qtyInCart = useMemo(() => {
    const counts = new Map()
    for (const line of lines) {
      counts.set(line.productId, (counts.get(line.productId) || 0) + line.qty)
    }
    return counts
  }, [lines])

  // Pratinjau diskon dibaca dari endpoint yang HANYA membaca.
  // POST /api/pelanggan tidak dipakai di sini karena endpoint itu menaikkan
  // visit_count setiap kali dipanggil -- artinya cukup mengetik ulang nomor
  // berkali-kali untuk mencapai ambang diskon.
  useEffect(() => {
    if (!loyaltyEnabled || !phoneNormalized || !isOnline) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/cashier/loyalty?phone=${encodeURIComponent(phoneNormalized)}`, {
        headers: { 'x-cashier-token': token },
        cache: 'no-store',
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.enabled) setLoyalty({ ...data, phone: phoneNormalized })
        })
        .catch(() => {
          // Gagal mengambil pratinjau tidak boleh menghalangi transaksi.
        })
    }, 400)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [loyaltyEnabled, phoneNormalized, isOnline, token])

  function addProduct(product) {
    setMessage(null)
    setLines((current) => {
      const index = current.findIndex((line) => line.productId === product.id)
      if (index >= 0) {
        const next = [...current]
        next[index] = { ...next[index], qty: next[index].qty + 1 }
        return next
      }
      return [...current, { key: nextKey(), productId: product.id, qty: 1 }]
    })
  }

  function changeQty(key, delta, absolute) {
    setLines((current) =>
      current
        .map((line) => {
          if (line.key !== key) return line
          const qty = absolute != null ? absolute : line.qty + delta
          return { ...line, qty: Math.min(999, qty) }
        })
        .filter((line) => line.qty > 0)
    )
  }

  function removeLine(key) {
    setLines((current) => current.filter((line) => line.key !== key))
  }

  async function handleFileChange(event) {
    const raw = event.target.files?.[0]
    if (!raw) return
    if (!raw.type.startsWith('image/')) {
      setMessage({ type: 'error', text: 'Bukti pembayaran harus berupa gambar.' })
      event.target.value = ''
      return
    }
    setMessage(null)
    const file = await compressImage(raw)
    setReceipt({ file, name: raw.name || 'bukti.jpg', url: URL.createObjectURL(file) })
  }

  function clearReceipt() {
    if (receipt?.url) URL.revokeObjectURL(receipt.url)
    setReceipt(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  function resetForm() {
    setLines([])
    setCashReceived('')
    setBuyerName('')
    setCustomerPhone('')
    setLoyalty(null)
    setSelectedPromo(null)
    clearReceipt()
  }

  function itemsPayload(list) {
    return JSON.stringify(
      list.map((line) => ({
        product_id: line.productId,
        qty: line.qty,
        // `subs` tetap dikirim (kosong) supaya bentuk payload sama dengan
        // yang dibaca normalizeItems di server.
        subs: [],
      }))
    )
  }

  const syncQueue = useCallback(async ({ includeBlocked = false } = {}) => {
    if (syncingRef.current) return
    const pending = syncCandidates(readQueue(token), { includeBlocked })
    if (pending.length === 0) return

    syncingRef.current = true
    lastAttemptRef.current = Date.now()
    setSyncing(true)

    let sent = 0
    let rejected = 0

    try {
      for (const entry of pending) {
        if (!readQueue(token).some((item) => item.clientTxId === entry.clientTxId)) continue
        let outcome
        try {
          outcome = await postTransaction(token, entry)
        } catch {
          // Hasil request tidak diketahui. Entry ini dan semua setelahnya tidak
          // disentuh agar retry dengan clientTxId yang sama tetap idempoten.
          break
        }

        const current = readQueue(token)
        const persisted = replaceQueue(
          token,
          transitionAfterSync(current, entry.clientTxId, outcome)
        )
        if (!persisted) {
          setMessage({
            type: 'warning',
            text: 'Status sinkronisasi tidak dapat disimpan di perangkat. Transaksi tetap di antrean untuk dicoba lagi.',
          })
          break
        }
        if (outcome.type === 'success') {
          sent += 1
          await dropReceiptBlob(entry.receiptKey)
        } else {
          rejected += 1
        }
      }
    } finally {
      syncingRef.current = false
      setSyncing(false)
      setRetryVersion((version) => version + 1)
    }

    if (sent > 0 || rejected > 0) {
      const parts = []
      if (sent > 0) parts.push(`${sent} transaksi offline berhasil dikirim`)
      if (rejected > 0) parts.push(`${rejected} ditolak server dan perlu ditinjau`)
      setMessage({ type: rejected > 0 ? 'warning' : 'success', text: `${parts.join(', ')}.` })
      if (sent > 0) router.refresh()
    }
  }, [token, router])

  useEffect(() => {
    if (!isOnline || queue.length === 0) return
    const wait = Math.max(0, RETRY_MS - (Date.now() - lastAttemptRef.current))
    const timer = setTimeout(() => {
      syncQueue()
    }, wait)
    return () => clearTimeout(timer)
  }, [isOnline, queue, retryVersion, syncQueue])

  async function queueOffline(payload, note) {
    const receiptKey = receipt?.file ? await storeReceiptBlob(payload.clientTxId, receipt.file) : null
    let receiptDataUrl = null
    if (receipt?.file && !receiptKey) {
      try {
        receiptDataUrl = await readFileAsDataUrl(receipt.file)
      } catch {
        receiptDataUrl = null
      }
    }
    const result = enqueue(token, {
      ...payload,
      receiptKey,
      receiptDataUrl,
      receiptName: receipt?.name || null,
      createdAt: Date.now(),
    })
    if (!result.ok) {
      if (receiptKey) await dropReceiptBlob(receiptKey)
      setMessage({
        type: 'error',
        text:
          result.reason === 'full'
            ? `Antrean offline penuh (${result.limit} transaksi). Sambungkan internet dulu supaya antrean terkirim.`
            : 'Transaksi tidak dapat disimpan di perangkat. Jangan tutup halaman; sambungkan internet lalu coba lagi.',
      })
      return false
    }
    setMessage({ type: 'warning', text: note })
    resetForm()
    return true
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (loading) return

    if (lines.length === 0) {
      setMessage({ type: 'error', text: 'Belum ada item yang dipilih.' })
      return
    }
    if (requireCustomerName && !buyerName.trim()) {
      setMessage({ type: 'error', text: 'Nama pembeli wajib diisi.' })
      return
    }
    if (paymentMethod === 'QRIS/TF' && receiptRequired && !receipt?.file) {
      setMessage({ type: 'error', text: 'Bukti pembayaran wajib difoto untuk QRIS/Transfer.' })
      return
    }
    if (paymentMethod === 'CASH' && (received == null ? total > 0 : received < total)) {
      setMessage({ type: 'error', text: `Uang tidak cukup. Total ${formatRupiah(total)}.` })
      return
    }
    // Validasi promo: submit_transaction() selalu mensyaratkan nomor HP
    // untuk promo apa pun (promo_usages.phone NOT NULL), bukan hanya promo
    // berkuota — jadi semua promo yang dipilih mewajibkan nomor HP.
    if (selectedPromo && !phoneNormalized) {
      setMessage({ type: 'error', text: 'Nomor HP wajib diisi untuk menggunakan promo ini.' })
      return
    }

    const payload = {
      clientTxId: crypto.randomUUID(),
      token,
      items: itemsPayload(lines),
      paymentMethod,
      cashReceived: paymentMethod === 'CASH' ? String(received ?? 0) : '',
      buyerName: buyerName.trim(),
      customerPhone: phoneNormalized || '',
      // Promo ikut masuk antrean offline sebagai field payload; entryToFormData
      // mengirimnya sebagai promoId saat entry akhirnya terkirim online.
      selectedPromo: selectedPromo?.id || null,
    }

    setLoading(true)
    setMessage(null)
    try {
      // Offline dulu, sebelum validasi promo apa pun: promo tidak pernah
      // dikonsumsi di perangkat. payload.selectedPromo ikut masuk antrean
      // dan divalidasi + dikonsumsi secara atomik oleh RPC saat entry
      // terkirim online. (Sebelumnya fetch validasi promo berjalan lebih
      // dulu, sehingga transaksi offline ber-promo selalu gagal di sini
      // dan tidak pernah masuk antrean.)
      if (!isOnline) {
        await queueOffline(payload, 'Sedang offline. Transaksi disimpan dan akan terkirim otomatis.')
        return
      }

      // Jika promo dipilih, validasi kelayakannya terlebih dahulu.
      // Ini read-only — konsumsi kuota hanya terjadi di submit_transaction().
      if (selectedPromo && phoneNormalized) {
        try {
          const promoRes = await fetch('/api/cashier/promo', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-cashier-token': token,
            },
            body: JSON.stringify({
              promoId: selectedPromo.id,
              phone: phoneNormalized,
            }),
          })
          if (!promoRes.ok) {
            const promoData = await promoRes.json()
            setMessage({ type: 'error', text: promoData.error || 'Promo tidak dapat digunakan.' })
            return
          }
        } catch {
          setMessage({ type: 'error', text: 'Gagal memvalidasi promo. Coba lagi.' })
          return
        }
      }

      let outcome
      try {
        outcome = await postTransaction(token, { ...payload, receiptFile: receipt?.file || null })
      } catch {
        await queueOffline(payload, 'Koneksi terputus. Transaksi disimpan di antrean offline.')
        return
      }

      if (outcome.type === 'rejected') {
        setMessage({ type: 'error', text: outcome.error })
        return
      }

      resetForm()
      router.push(`/r/${outcome.data.transactionId}`)
    } finally {
      setLoading(false)
    }
  }

  // Ringkasan isi entry antrean ("Kopi x2") untuk daftar offline -- terutama
  // daftar perlu ditinjau, supaya kasir bisa melihat transaksi mana yang
  // ditolak dan kenapa tanpa membuka payload mentahnya.
  function entryItemsLabel(entry) {
    try {
      const items = JSON.parse(entry?.items || '[]')
      if (!Array.isArray(items) || items.length === 0) return ''
      return items
        .map((item) => `${byId.get(item.product_id)?.name || 'Produk'} x${item.qty}`)
        .join(', ')
    } catch {
      return ''
    }
  }

  async function deleteQueuedEntry(entry) {
    const persisted = replaceQueue(
      token,
      transitionAfterSync(readQueue(token), entry.clientTxId, { type: 'delete' })
    )
    if (persisted) await dropReceiptBlob(entry.receiptKey)
  }

  const summary = (
    <div className="pos-summary">
      <div className="pos-summary-row">
        <span>Subtotal</span>
        <span>{formatRupiah(subtotal)}</span>
      </div>
      {discount > 0 && (
        <div className="pos-summary-row pos-summary-discount">
          <span>Diskon pelanggan setia ({discountPercent}%)</span>
          <span>-{formatRupiah(discount)}</span>
        </div>
      )}
      {selectedPromo && promoDiscount > 0 && (
        <div className="pos-summary-row pos-summary-discount">
          <span>Promo: {selectedPromo.name}</span>
          <span>-{formatRupiah(promoDiscount)}</span>
        </div>
      )}
      <div className="pos-summary-row pos-summary-total">
        <span>Total Bayar</span>
        <span>{formatRupiah(total)}</span>
      </div>
      {paymentMethod === 'CASH' && (
        <>
          <div className="pos-summary-row">
            <span>Uang Diterima</span>
            <span>{received != null ? formatRupiah(received) : '-'}</span>
          </div>
          <div className="pos-summary-row pos-summary-change">
            <span>Kembalian</span>
            <span>{change != null ? formatRupiah(change) : '-'}</span>
          </div>
        </>
      )}
    </div>
  )

  if (products.length === 0) {
    return (
      <div className="pos">
        <div className="pos-empty">
          <strong>Belum ada produk</strong>
          <p style={{ margin: 0 }}>
            Minta pemilik toko menambahkan produk di Dashboard → Gudang Produk. Produk bisa
            dikelompokkan per kategori supaya mudah dicari.
          </p>
        </div>
      </div>
    )
  }

  return (
    <form className="pos" onSubmit={handleSubmit}>
      <div className="flex flex-wrap items-center gap-2" style={{ marginBottom: 16 }}>
        <span className={`pos-status ${isOnline ? 'pos-status-online' : 'pos-status-offline'}`}>
          <span className="pos-dot" aria-hidden="true" />
          {isOnline ? 'Online' : 'Offline - transaksi disimpan di perangkat'}
        </span>
        {pendingEntries.length > 0 && (
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {pendingEntries.length} menunggu terkirim
          </span>
        )}
        {reviewEntries.length > 0 && (
          <span className="offline-review-chip" role="status">
            {reviewEntries.length} perlu ditinjau
          </span>
        )}
        {queue.length > 0 && (
          <button
            type="button"
            className="pos-text-btn"
            onClick={() => syncQueue({ includeBlocked: true })}
            disabled={!isOnline || syncing}
          >
            {syncing ? 'Mengirim...' : 'Kirim sekarang'}
          </button>
        )}
      </div>

      {message && (
        <div className={`alert alert-${message.type}`} role="status" aria-live="polite">
          {message.text}
        </div>
      )}

      <div className="pos-layout">
        <div className="pos-col pos-col-main">
          <fieldset style={{ border: 0, padding: 0, margin: '0 0 20px' }}>
        <legend className="label" style={{ padding: 0, marginBottom: 8 }}>
          Pilih Produk
        </legend>

        {/* Pencarian: menyaring nama produk DAN nama kategorinya. */}
        <div className="pos-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari produk atau kategori..."
            aria-label="Cari produk"
          />
          {search && (
            <button
              type="button"
              className="pos-search-clear"
              onClick={() => setSearch('')}
              aria-label="Bersihkan pencarian"
            >
              &times;
            </button>
          )}
        </div>

        {productGroups.length === 0 ? (
          <div className="pos-empty">
            <strong>Produk tidak ditemukan</strong>
            <p style={{ margin: 0 }}>Coba kata kunci lain.</p>
          </div>
        ) : (
          productGroups.map((group) => (
            <section key={group.category} className="pos-category">
              <h3 className="pos-category-title">
                {group.category}
                <span className="pos-category-count">{group.products.length}</span>
              </h3>
              <div className="pos-grid">
                {group.products.map((product) => {
                  const inCart = qtyInCart.get(product.id) || 0
                  // Produk RECIPE stoknya berada di bahan baku (resep), bukan di
                  // products.stock. Jangan tandai habis berdasarkan products.stock;
                  // RPC submit_transaction tetap memvalidasi ketersediaan bahan
                  // baku saat pembayaran.
                  const isRecipe = product.stock_mode === 'RECIPE'
                  const soldOut = !isRecipe && Number(product.stock) <= 0
                  return (
                    <button
                      key={product.id}
                      type="button"
                      className="pos-product"
                      onClick={() => addProduct(product)}
                      disabled={soldOut}
                      aria-pressed={inCart > 0}
                      aria-label={`${product.name}, ${formatRupiah(product.price)}${soldOut ? ', stok habis' : ''}`}
                    >
                      {product.image_url && (
                        <div className="pos-product-img-wrap">
                          <img
                            src={product.image_url}
                            alt=""
                            className="pos-product-img"
                            loading="lazy"
                          />
                        </div>
                      )}
                      <span className="pos-product-title">{product.name}</span>
                      <span className="pos-product-price">{formatRupiah(product.price)}</span>
                      <span className="pos-product-stock">
                        {soldOut ? 'Stok habis' : isRecipe ? 'Resep' : `Stok ${product.stock}`}
                      </span>
                      {inCart > 0 && <span className="pos-badge">{inCart}</span>}
                    </button>
                  )
                })}
              </div>
            </section>
          ))
        )}
      </fieldset>

      {lines.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <span className="label">Keranjang</span>
          {lines.map((line) => {
            const product = byId.get(line.productId)
            return (
              <div key={line.key} className="pos-line">
                <div className="pos-line-head">
                  <span className="pos-line-name">
                    {product?.name || 'Produk terhapus'}
                    <br />
                    <span className="pos-product-price">{formatRupiah(priceOf(line.productId))}</span>
                  </span>
                  <div className="qty-stepper">
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => changeQty(line.key, -1)}
                      aria-label={`Kurangi ${product?.name || 'item'}`}
                    >
                      &minus;
                    </button>
                    <input
                      className="qty-input"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="999"
                      value={line.qty}
                      onChange={(e) => changeQty(line.key, 0, parseRupiah(e.target.value) ?? 1)}
                      aria-label={`Jumlah ${product?.name || 'item'}`}
                    />
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => changeQty(line.key, 1)}
                      aria-label={`Tambah ${product?.name || 'item'}`}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => removeLine(line.key)}
                    aria-label={`Hapus ${product?.name || 'item'} dari keranjang`}
                  >
                    &times;
                  </button>
                </div>

              </div>
            )
          })}
        </div>
      )}

        </div>

        <div className="pos-col pos-col-side">
          <div className="form-group">
            <label className="label" htmlFor="pos-buyer">
          Nama Pembeli {requireCustomerName ? '(wajib)' : '(opsional)'}
        </label>
        <input
          id="pos-buyer"
          className="input"
          type="text"
          value={buyerName}
          onChange={(e) => setBuyerName(e.target.value)}
          maxLength={120}
          placeholder="Contoh: Bu Sri"
          required={requireCustomerName}
        />
      </div>

      {(loyaltyEnabled || promos.length > 0) && (
        <div className="form-group">
          <label className="label" htmlFor="pos-phone">
            {loyaltyEnabled
              ? 'No. HP Pelanggan (opsional, untuk diskon pelanggan setia)'
              : 'No. HP Pelanggan (wajib bila memakai promo)'}
          </label>
          <input
            id="pos-phone"
            className="input"
            type="tel"
            inputMode="numeric"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            maxLength={20}
            placeholder="08xxxxxxxxxx"
          />
          <p style={{ margin: '6px 0 0', fontSize: '0.8125rem', color: 'var(--text-muted)' }} aria-live="polite">
            {!phoneNormalized && customerPhone
              ? 'Nomor belum lengkap.'
              : loyaltyFor?.eligible
                ? `${loyaltyFor.name || 'Pelanggan'} - kunjungan ke-${loyaltyFor.visitCount + 1}, dapat diskon ${loyaltyFor.discountPercent}%.`
                : loyaltyFor?.known
                  ? `${loyaltyFor.name || 'Pelanggan'} - kunjungan ke-${loyaltyFor.visitCount + 1}, ${loyaltyFor.visitsToGo} lagi untuk dapat diskon.`
                  : selectedPromo && !loyaltyEnabled
                    ? 'Nomor HP wajib diisi untuk menggunakan promo.'
                    : phoneNormalized && loyaltyEnabled
                      ? `Pelanggan baru. Diskon setelah ${visitThreshold} kunjungan.`
                      : loyaltyEnabled
                        ? 'Diisi kalau pembeli ingin kunjungannya dihitung.'
                        : 'Diisi kalau pembeli memakai promo.'}
          </p>
        </div>
      )}

      {/* Promo selection — tidak digate loyaltyEnabled lagi: cukup ada
          promo aktif untuk toko ini (sudah difilter server per periode). */}
      {promos.length > 0 && (
        <div className="form-group">
          <label className="label" htmlFor="pos-promo">
            Promo (opsional)
          </label>
          <select
            id="pos-promo"
            className="input"
            value={selectedPromo?.id || ''}
            onChange={(e) => {
              const promo = promos.find((p) => p.id === e.target.value)
              setSelectedPromo(promo || null)
              if (promo && !phoneNormalized) {
                setMessage({ type: 'error', text: 'Nomor HP wajib diisi untuk menggunakan promo ini.' })
              } else {
                setMessage(null)
              }
            }}
          >
            <option value="">-- Pilih promo --</option>
            {promos.map((promo) => (
              <option key={promo.id} value={promo.id}>
                {promo.name} ({promo.type === 'fixed_price' ? 'Harga Fix' : 'Diskon ' + promo.value + '%'})
                {promo.usage_limit_per_phone ? ` - max ${promo.usage_limit_per_phone}x per HP` : ''}
              </option>
            ))}
          </select>
          {selectedPromo && (
            <p style={{ margin: '6px 0 0', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
              Promo: {selectedPromo.name} (wajib nomor HP)
            </p>
          )}
        </div>
      )}

      <div className="form-group">
        <span className="label">Metode Pembayaran</span>
        <div className="flex gap-2">
          {['CASH', 'QRIS/TF'].map((method) => (
            <button
              key={method}
              type="button"
              className="pos-product"
              style={{ minHeight: 'var(--tap-target)', flex: 1 }}
              aria-pressed={paymentMethod === method}
              onClick={() => {
                setPaymentMethod(method)
                setMessage(null)
              }}
            >
              {method === 'CASH' ? 'Tunai' : 'QRIS / Transfer'}
            </button>
          ))}
        </div>
      </div>

      {paymentMethod === 'QRIS/TF' && (
        <div className="form-group">
          <span className="label">
            Bukti Pembayaran {receiptRequired ? '(wajib)' : '(opsional)'}
          </span>
          {receipt ? (
            <div className="receipt-preview">
              {/* blob: URL lokal, bukan aset yang bisa dioptimasi next/image */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="receipt-thumb" src={receipt.url} alt="Pratinjau bukti pembayaran" />
              <span className="receipt-name">{receipt.name}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={clearReceipt}
                aria-label="Hapus bukti pembayaran"
              >
                &times;
              </button>
            </div>
          ) : (
            <label className="file-picker">
              <span>Ambil / pilih foto bukti</span>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
              />
            </label>
          )}
        </div>
      )}

      {paymentMethod === 'CASH' && (
        <div className="form-group">
          <label className="label" htmlFor="pos-cash">
            Uang Diterima
          </label>
          <div className="quick-cash">
            {QUICK_CASH.map((nominal) => (
              <button
                key={nominal}
                type="button"
                onClick={() => setCashReceived(String((received || 0) + nominal))}
              >
                +{nominal >= 1000 ? `${nominal / 1000}rb` : nominal}
              </button>
            ))}
            <button type="button" onClick={() => setCashReceived(String(total))}>
              Uang pas
            </button>
            <button type="button" onClick={() => setCashReceived('')}>
              Hapus
            </button>
          </div>
          <input
            id="pos-cash"
            className="input"
            type="text"
            inputMode="numeric"
            value={cashReceived ? Number(cashReceived).toLocaleString('id-ID') : ''}
            onChange={(e) => setCashReceived(String(parseRupiah(e.target.value) ?? ''))}
            placeholder="0"
          />
        </div>
      )}

      {summary}

      <button
        type="submit"
        className="btn btn-primary pos-submit-btn"
        disabled={loading || lines.length === 0}
      >
        {loading ? 'Mengirim...' : `Kirim - ${formatRupiah(total)}`}
      </button>

      {queue.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <span className="label">Antrean Offline ({queue.length})</span>

          {pendingEntries.length > 0 && (
            <>
              <p className="offline-queue-sub">Menunggu terkirim ({pendingEntries.length})</p>
              {pendingEntries.map((entry) => (
                <div key={entry.clientTxId} className="pos-line-head" style={{ fontSize: '0.8125rem' }}>
                  <span className="pos-line-name">
                    {formatDateTimeWib(entry.createdAt)} &middot; {entry.paymentMethod}
                    {entry.receiptKey || entry.receiptDataUrl ? ' (dengan bukti)' : ''}
                    {entryItemsLabel(entry) && (
                      <>
                        <br />
                        <span style={{ color: 'var(--text-muted)' }}>{entryItemsLabel(entry)}</span>
                      </>
                    )}
                    <br />
                    <span style={{ color: 'var(--text-muted)' }}>Menunggu sinkronisasi</span>
                  </span>
                  <button
                    type="button"
                    className="pos-text-btn"
                    onClick={() => deleteQueuedEntry(entry)}
                    disabled={syncing}
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </>
          )}

          {reviewEntries.length > 0 && (
            <div className="offline-review">
              <p className="offline-queue-sub offline-review-title">
                Perlu ditinjau ({reviewEntries.length})
              </p>
              <p className="offline-review-note">
                Transaksi berikut tersimpan di perangkat ini, tetapi ditolak server dan BELUM
                tercatat. Periksa penyebabnya, perbaiki (mis. tambah stok), lalu coba kirim lagi
                &mdash; atau hapus kalau transaksi ini memang tidak jadi dicatat.
              </p>
              {reviewEntries.map((entry) => (
                <div key={entry.clientTxId} className="pos-line-head" style={{ fontSize: '0.8125rem' }}>
                  <span className="pos-line-name">
                    {formatDateTimeWib(entry.createdAt)} &middot; {entry.paymentMethod}
                    {entry.receiptKey || entry.receiptDataUrl ? ' (dengan bukti)' : ''}
                    {entryItemsLabel(entry) && (
                      <>
                        <br />
                        <span style={{ color: 'var(--text-muted)' }}>{entryItemsLabel(entry)}</span>
                      </>
                    )}
                    <br />
                    <span style={{ color: 'var(--danger)' }}>
                      Perlu ditinjau: {entry.syncError || 'Transaksi ditolak server.'}
                    </span>
                    {entry.syncErrorCode === 'insufficient_stock' && (
                      <>
                        <br />
                        <span style={{ color: 'var(--text-muted)' }}>
                          Stok tidak mencukupi saat transaksi ini diterima server. Tambah stok
                          dulu, lalu coba kirim lagi.
                        </span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className="pos-text-btn"
                    onClick={() => syncQueue({ includeBlocked: true })}
                    disabled={!isOnline || syncing}
                  >
                    Coba kirim lagi
                  </button>
                  <button
                    type="button"
                    className="pos-text-btn"
                    onClick={() => deleteQueuedEntry(entry)}
                    disabled={syncing}
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
          )}

          <p style={{ margin: '8px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Antrean yang menunggu terkirim akan terkirim otomatis begitu internet kembali. Jangan
            tutup halaman ini sebelum antrean kosong. Yang perlu ditinjau tidak ikut terkirim
            otomatis &mdash; kirim lagi secara manual setelah diperbaiki.
          </p>
        </div>
      )}
        </div>
      </div>
    </form>
  )
}

/** Membentuk FormData yang dibaca route transaksi. Satu fungsi untuk jalur
 * online dan jalur antrean offline, supaya keduanya tidak bisa lagi berbeda
 * bentuk. Token hanya dikirim sebagai header, tidak pernah menjadi field form. */
async function entryToFormData(entry) {
  const fd = new FormData()
  fd.append('items', entry.items)
  fd.append('paymentMethod', entry.paymentMethod)
  fd.append('cashReceived', entry.cashReceived || '')
  fd.append('buyerName', entry.buyerName || '')
  fd.append('customerPhone', entry.customerPhone || '')
  fd.append('clientTxId', entry.clientTxId)
  if (entry.selectedPromo) fd.append('promoId', entry.selectedPromo)

  let file = entry.receiptFile || null
  if (!file && entry.receiptKey) file = await takeReceiptBlob(entry.receiptKey, entry.receiptName)
  if (!file && entry.receiptDataUrl) file = dataUrlToFile(entry.receiptDataUrl, entry.receiptName)
  if (file) fd.append('receipt', file)

  return fd
}

async function postTransaction(token, entry) {
  const response = await fetch('/api/cashier/transactions', {
    method: 'POST',
    headers: {
      'x-cashier-token': token,
    },
    body: await entryToFormData(entry),
  })

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (response.ok && data?.success) return { type: 'success', data }
  return {
    type: 'rejected',
    error: data?.error || 'Transaksi ditolak server. Periksa data lalu coba lagi.',
    // Penyebab penolakan dari server (mis. insufficient_stock) ikut disimpan
    // di entry antrean supaya daftar "Perlu ditinjau" bisa menjelaskan
    // alasannya dengan benar.
    code: data?.code || null,
  }
}
