'use client'

import { useCallback, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import {
  PRO_PRICE_IDR,
  PRO_ANNUAL_PRICE_IDR,
  ON_TABLE_ADDON_PRICE_IDR,
  INVENTORY_ADDON_PRICE_IDR,
  PRO_BUNDLE_MONTHLY_PRICE_IDR,
  PRO_BUNDLE_ANNUAL_PRICE_IDR,
} from '@/lib/plan'
import { formatRupiah } from '@/lib/format'

// Harga dibaca dari PRO_PRICE_IDR, tidak lagi ditulis ulang di sini. Sebelumnya
// banner ini menjanjikan "Rp 189.000 / bulan" sementara app/api/payment/route.js
// menagih PRO_PRICE_IDR -- dua angka berbeda untuk satu produk, di layar yang
// justru dipakai orang untuk memutuskan membeli. Daftar fiturnya juga diperbaiki:
// klaim device binding dihapus karena tidak ada penegakan pengikatan perangkat
// di kode (kontrol aksesnya login kasir per akun), dan "transaksi tanpa batas"
// sekarang berlaku di paket GRATIS juga.

// --- Order tertunda --------------------------------------------------------
// localStorage dijadikan SATU-SATUNYA sumber kebenaran untuk "ada pembayaran
// yang belum selesai", lalu dibaca lewat useSyncExternalStore -- pola yang sama
// dengan app/r/[id]/PrintButton.js.
//
// Sebelumnya nilainya dibaca di dalam useEffect lalu disalin ke useState. Itu
// menghasilkan dua sumber kebenaran untuk satu fakta, dan render kedua yang
// langsung menyusul render pertama (cascading render) yang ditandai
// react-hooks/set-state-in-effect sebagai error.
//
// Karena komponen ini juga MENULIS nilai itu, setiap penulisan memanggil emit()
// supaya pembacanya ikut diperbarui. Event `storage` ikut didengarkan agar tab
// lain yang menyelesaikan pembayaran (dan menghapus kuncinya) juga membuat
// banner di tab ini hilang.

const ORDER_KEY = 'yandihan_pending_order'
const STORE_KEY = 'yandihan_pending_store'

const listeners = new Set()

function emitPendingOrderChange() {
  for (const notify of listeners) notify()
}

function subscribePendingOrder(onStoreChange) {
  listeners.add(onStoreChange)
  window.addEventListener('storage', onStoreChange)
  return () => {
    listeners.delete(onStoreChange)
    window.removeEventListener('storage', onStoreChange)
  }
}

function savePendingOrder(orderId, storeId) {
  try {
    localStorage.setItem(ORDER_KEY, orderId)
    localStorage.setItem(STORE_KEY, storeId)
  } catch {
    // localStorage bisa diblokir (mode privat). Pembayarannya tetap jalan;
    // yang hilang hanya tombol "Cek Status" setelah halaman dimuat ulang.
  }
  emitPendingOrderChange()
}

function clearPendingOrder() {
  try {
    localStorage.removeItem(ORDER_KEY)
    localStorage.removeItem(STORE_KEY)
  } catch {
    // Tidak ada yang bisa dilakukan, dan tidak ada yang perlu dilaporkan.
  }
  emitPendingOrderChange()
}

/** Snapshot di server selalu null: localStorage tidak ada di sana, dan
 *  mengembalikan null membuat markup server cocok dengan render pertama di
 *  browser sebelum store terbaca. */
const pendingOrderServerSnapshot = () => null

export default function UpgradeBanner({
  storeId,
  subscriptionTier,
  subscriptionEndDate,
  trialEndDate = null,
  trialDaysLeft = 0,
  trialEnded = false,
  onTableEnabled = false,
  onTableUntil = null,
  inventoryEnabled = false,
  inventoryUntil = null,
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [statusMsg, setStatusMsg] = useState(null)

  const readPendingOrder = useCallback(() => {
    try {
      if (localStorage.getItem(STORE_KEY) !== storeId) return null
      return localStorage.getItem(ORDER_KEY)
    } catch {
      return null
    }
  }, [storeId])

  const pendingOrderId = useSyncExternalStore(
    subscribePendingOrder,
    readPendingOrder,
    pendingOrderServerSnapshot
  )

  const handleUpgrade = async (planType = 'monthly') => {
    setLoading(true)
    setStatusMsg(null)
    try {
      const res = await fetch('/api/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, planType })
      })

      const data = await res.json()

      if (!res.ok || !data.invoiceUrl) {
        setStatusMsg({ type: 'error', text: data.error || 'Gagal membuat transaksi. Coba lagi.' })
        return
      }

      // Store orderId for fallback verify
      if (data.orderId) {
        savePendingOrder(data.orderId, storeId)
      }

      // Redirect ke halaman pembayaran Xendit. assign() dipakai (bukan
      // window.location.href = ...) supaya tidak melanggar aturan immutability
      // React Compiler untuk nilai milik objek global.
      window.location.assign(data.invoiceUrl)
    } catch (error) {
      console.error('Gagal membuka pembayaran', { message: error?.message })
      setStatusMsg({ type: 'error', text: 'Terjadi kesalahan saat membuka pembayaran. Coba lagi.' })
    } finally {
      setLoading(false)
    }
  }

  // Tombol "Cek Status". Sebelumnya tombol ini hanya memindahkan halaman ke
  // /dashboard/billing tanpa benar-benar bertanya ke Xendit, dan hanya muncul
  // untuk paket GRATIS -- padahal pembelian add-on dilakukan justru saat PRO
  // sudah aktif, sehingga pembeli tidak punya cara memicu verifikasi.
  const handleVerify = async () => {
    if (!pendingOrderId) return
    setLoading(true)
    setStatusMsg(null)
    try {
      const res = await fetch('/api/payment/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: pendingOrderId }),
      })
      const data = await res.json()

      if (data?.paid) {
        clearPendingOrder()
        setStatusMsg({ type: 'success', text: 'Pembayaran terkonfirmasi. Paket Anda sudah diperbarui.' })
        router.refresh()
        return
      }

      setStatusMsg({
        type: 'error',
        text:
          data?.error ||
          `Pembayaran belum lunas (status: ${data?.status || 'PENDING'}). Selesaikan dulu di halaman Xendit.`,
      })
    } catch (error) {
      console.error('Cek status pembayaran gagal', { message: error?.message })
      setStatusMsg({ type: 'error', text: 'Gagal memeriksa status pembayaran. Coba lagi.' })
    } finally {
      setLoading(false)
    }
  }

  const statusMessage = statusMsg ? (
    <div style={{
      padding: '0.875rem 1rem',
      borderRadius: '10px',
      backgroundColor: statusMsg.type === 'success' ? '#dcfce7' : statusMsg.type === 'error' ? '#fee2e2' : '#fef3c7',
      color: statusMsg.type === 'success' ? '#15803d' : statusMsg.type === 'error' ? '#b91c1c' : '#92400e',
      fontSize: '0.9rem',
      fontWeight: '500'
    }}>
      {statusMsg.text}
    </div>
  ) : null

  // Ditampilkan untuk SEMUA paket. Dulu syaratnya `subscriptionTier === 'FREE'`,
  // padahal pembelian add-on dilakukan saat PRO sudah aktif -- jadi pembeli
  // add-on tidak pernah melihat tombol "Cek Status" sama sekali.
  const pendingNotice = pendingOrderId ? (
    <div style={{
      padding: '0.875rem 1rem',
      borderRadius: '10px',
      backgroundColor: '#fef3c7',
      border: '1px solid #fcd34d',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: '0.75rem'
    }}>
      <div>
        <p style={{ margin: 0, fontWeight: '700', color: '#92400e', fontSize: '0.9rem' }}>
          ⏳ Ada pembayaran yang belum selesai
        </p>
        <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#b45309' }}>
          Jika Anda sudah membayar, klik &quot;Cek Status&quot; untuk memeriksa langsung ke Xendit.
        </p>
      </div>
      <button
        onClick={handleVerify}
        disabled={loading}
        style={{
          backgroundColor: '#d97706',
          color: 'white',
          border: 'none',
          padding: '0.5rem 1rem',
          borderRadius: '99px',
          fontWeight: '700',
          cursor: 'pointer',
          fontSize: '0.85rem',
          whiteSpace: 'nowrap'
        }}
      >
        {loading ? '...' : '🔍 Cek Status'}
      </button>
    </div>
  ) : null

  const addonPillStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    backgroundColor: '#dcfce7',
    color: '#15803d',
    border: '1px solid #86efac',
    padding: '0.4rem 0.9rem',
    borderRadius: '99px',
    fontWeight: '700',
    fontSize: '0.8rem',
  }
  const addonButtonStyle = {
    backgroundColor: '#7c3aed',
    color: 'white',
    border: 'none',
    padding: '0.5rem 1rem',
    borderRadius: '99px',
    fontWeight: '700',
    cursor: 'pointer',
    fontSize: '0.85rem',
  }
  const renderAddonControl = ({ enabled, until, label, price, planType }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
      {enabled ? (
        <>
          <span style={addonPillStyle}>
            ✓ {label} aktif
            {until
              ? ` s/d ${new Date(until).toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}`
              : ''}
          </span>
          {until && (
            <button
              onClick={() => handleUpgrade(planType)}
              disabled={loading}
              style={addonButtonStyle}
            >
              {loading ? '...' : `Perpanjang +30 hari (+${formatRupiah(price)})`}
            </button>
          )}
        </>
      ) : (
        <button
          onClick={() => handleUpgrade(planType)}
          disabled={loading}
          style={addonButtonStyle}
        >
          {loading ? '...' : `Aktifkan ${label} (+${formatRupiah(price)})`}
        </button>
      )}
    </div>
  )
  const addonControls = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {renderAddonControl({
        enabled: onTableEnabled,
        until: onTableUntil,
        label: 'On the Table',
        price: ON_TABLE_ADDON_PRICE_IDR,
        planType: 'on_table_addon',
      })}
      {renderAddonControl({
        enabled: inventoryEnabled,
        until: inventoryUntil,
        label: 'Inventory Gudang',
        price: INVENTORY_ADDON_PRICE_IDR,
        planType: 'inventory_addon',
      })}
    </div>
  )
  const bundleButtonStyle = {
    backgroundColor: 'transparent',
    color: 'var(--primary-color)',
    border: '1px dashed var(--primary-color)',
    padding: '0.5rem 1rem',
    borderRadius: '99px',
    fontWeight: '700',
    cursor: 'pointer',
    fontSize: '0.82rem',
  }
  const bundleControls = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        flexWrap: 'wrap',
        marginTop: '0.25rem',
      }}
    >
      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>
        Bundling lengkap (PRO + 2 add-on):
      </span>
      <button
        onClick={() => handleUpgrade('bundle')}
        disabled={loading}
        style={bundleButtonStyle}
      >
        {loading ? '...' : `Bulanan ${formatRupiah(PRO_BUNDLE_MONTHLY_PRICE_IDR)}`}
      </button>
      <button
        onClick={() => handleUpgrade('bundle_annual')}
        disabled={loading}
        style={bundleButtonStyle}
      >
        {loading ? '...' : `Tahunan ${formatRupiah(PRO_BUNDLE_ANNUAL_PRICE_IDR)}`}
      </button>
    </div>
  )

  // === PRO tier: show expiry info instead ===
  if (subscriptionTier !== 'FREE') {

    if (!subscriptionEndDate) {
      // PRO permanen (diberikan manual): tidak ada tanggal berakhir, tapi
      // status add-on dan pesan pembayaran tetap perlu tampil.
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {statusMessage}
          {pendingNotice}
          {addonControls}
          {bundleControls}
        </div>
      )
    }

    // Uji coba 30 hari: tampilkan hitung mundur dan tombol berlangganan
    // SELALU (bukan hanya 7 hari terakhir), karena setelah habis fitur PRO
    // terkunci. Add-on tetap boleh dibeli saat uji coba: masa aktifnya
    // mengikuti PRO, jadi ikut terkunci kalau uji coba berakhir tanpa
    // berlangganan.
    if (trialEndDate) {
      const trialExpiry = new Date(trialEndDate)

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {statusMessage}
          {pendingNotice}

          <div style={{
            padding: '1rem 1.5rem',
            backgroundColor: '#eef2ff',
            borderRadius: '12px',
            border: '1px solid #c7d2fe',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '1.5rem' }}>🎁</span>
              <div>
                <p style={{ margin: 0, fontWeight: '700', color: '#3730a3' }}>
                  Masa Uji Coba PRO — {trialDaysLeft} hari lagi
                </p>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#4338ca' }}>
                  Semua fitur PRO aktif hingga{' '}
                  <strong>
                    {trialExpiry.toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </strong>
                  . Setelah itu kasir kembali dibatasi 1 akun dan fitur premium terkunci.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => handleUpgrade('monthly')}
                disabled={loading}
                style={{
                  backgroundColor: '#4338ca',
                  color: 'white',
                  border: 'none',
                  padding: '0.5rem 1rem',
                  borderRadius: '99px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {loading ? '...' : `Berlangganan ${formatRupiah(PRO_PRICE_IDR)}/bln`}
              </button>
              <button
                onClick={() => handleUpgrade('annual')}
                disabled={loading}
                style={{
                  backgroundColor: '#fff',
                  color: '#4338ca',
                  border: '1px solid #4338ca',
                  padding: '0.5rem 1rem',
                  borderRadius: '99px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {loading ? '...' : `1 Tahun ${formatRupiah(PRO_ANNUAL_PRICE_IDR)}`}
              </button>
            </div>
          </div>

          <div style={{ marginTop: '0.5rem' }}>
            {addonControls}
            {bundleControls}
          </div>
        </div>
      )
    }

    const expiry = new Date(subscriptionEndDate)
    const now = new Date()
    const daysLeft = Math.ceil((expiry - now) / (1000 * 60 * 60 * 24))
    const isExpiringSoon = daysLeft <= 7

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {statusMessage}
        {pendingNotice}

        <div style={{
          padding: '1rem 1.5rem',
          backgroundColor: isExpiringSoon ? '#fef3c7' : '#f0fdf4',
          borderRadius: '12px',
          border: `1px solid ${isExpiringSoon ? '#fcd34d' : '#86efac'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '1.5rem' }}>{isExpiringSoon ? '⚠️' : '✨'}</span>
            <div>
              <p style={{ margin: 0, fontWeight: '700', color: isExpiringSoon ? '#92400e' : '#15803d' }}>
                Paket PRO Aktif
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem', color: isExpiringSoon ? '#b45309' : '#166534' }}>
                Berlaku hingga: <strong>{expiry.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} ({daysLeft > 0 ? daysLeft + ' hari lagi' : 'Sudah berakhir'})</strong>
              </p>
            </div>
          </div>
          <div style={{ marginTop: '0.5rem' }}>
            {addonControls}
            {bundleControls}
          </div>
          {isExpiringSoon && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => handleUpgrade('monthly')}
                disabled={loading}
                style={{
                  backgroundColor: '#d97706',
                  color: 'white',
                  border: 'none',
                  padding: '0.5rem 1rem',
                  borderRadius: '99px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {loading ? '...' : '+1 Bulan'}
              </button>
              <button
                onClick={() => handleUpgrade('annual')}
                disabled={loading}
                style={{
                  backgroundColor: '#b45309',
                  color: 'white',
                  border: 'none',
                  padding: '0.5rem 1rem',
                  borderRadius: '99px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {loading ? '...' : '+1 Tahun (Hemat 17%)'}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  // === FREE tier: show upgrade banner ===
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {statusMessage}
      {pendingNotice}

      {/* Main upgrade banner */}
      <div style={{
        padding: '1.5rem',
        backgroundColor: 'var(--primary-color)',
        color: 'white',
        borderRadius: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        boxShadow: 'var(--shadow-md)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ position: 'absolute', right: '-20px', top: '-20px', width: '150px', height: '150px', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: '50%', filter: 'blur(20px)' }}></div>
        <h3 style={{ fontSize: '1.25rem', fontWeight: '700', margin: 0, position: 'relative', zIndex: 10 }}>
          {trialEnded ? 'Masa uji coba 30 hari sudah berakhir' : 'Upgrade ke Yandihan PRO ✨'}
        </h3>
        <p style={{ margin: 0, fontSize: '0.95rem', opacity: 0.9, position: 'relative', zIndex: 10, maxWidth: '600px', lineHeight: 1.6 }}>
          {trialEnded
            ? 'Transaksi dan data Anda tetap aman, tetapi kasir kembali dibatasi 1 akun serta fitur loyalitas dan On the Table terkunci. Berlangganan untuk membuka semuanya lagi.'
            : 'Kasir tanpa batas, program loyalitas pelanggan, dan laporan lanjutan. Hanya'}
          {!trialEnded && (
            <strong> {formatRupiah(PRO_PRICE_IDR)} / bulan</strong>
          )}
          {!trialEnded && ', tanpa penagihan otomatis.'}
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            onClick={() => handleUpgrade('monthly')}
            disabled={loading}
            style={{
              backgroundColor: 'var(--secondary-color)',
              color: 'var(--primary-color)',
              border: 'none',
              padding: '0.75rem 1.25rem',
              borderRadius: '99px',
              fontWeight: '700',
              cursor: 'pointer',
              position: 'relative',
              zIndex: 10,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.9rem'
            }}
          >
            {loading ? <span style={{ opacity: 0.7 }}>Memproses...</span> : `🚀 Bulanan (${formatRupiah(PRO_PRICE_IDR)}/bln)`}
          </button>
          <button
            onClick={() => handleUpgrade('annual')}
            disabled={loading}
            style={{
              backgroundColor: '#fff',
              color: 'var(--primary-color)',
              border: 'none',
              padding: '0.75rem 1.25rem',
              borderRadius: '99px',
              fontWeight: '700',
              cursor: 'pointer',
              position: 'relative',
              zIndex: 10,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.9rem'
            }}
          >
            {loading ? <span style={{ opacity: 0.7 }}>Memproses...</span> : `⭐ 1 Tahun Hemat 17% (${formatRupiah(PRO_ANNUAL_PRICE_IDR)}/thn)`}
          </button>
        </div>
      </div>

      {bundleControls}
    </div>
  )
}