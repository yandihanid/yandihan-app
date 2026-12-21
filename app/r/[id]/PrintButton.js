'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import BluetoothPrinterSelector from '@/components/BluetoothPrinterSelector'

const PREFIX = 'yandihan_cashier_meta_'

// Token TIDAK lagi dikirim dari server (temuan A4: halaman struk ini publik dan
// dulu menyertakan cashiers.token di HTML, sehingga setiap pembeli yang membuka
// struknya mendapat kredensial POS permanen). Perangkat kasir sudah menyimpan
// metanya sendiri saat membuka /c/<token>, jadi tombol "Kembali ke Kasir" hanya
// muncul di perangkat itu.
//
// useSyncExternalStore, bukan useEffect + setState: nilainya dibaca dari
// localStorage (sumber di luar React) dan snapshot server-nya null, jadi tidak
// ada render berantai dan tidak ada hydration mismatch.
const subscribe = () => () => {}

// Perangkat bisa menyimpan beberapa meta kasir sekaligus (misalnya owner
// dengan lebih dari satu toko). Cocokkan store_id dengan toko struk ini agar
// tombol tidak mengarah ke kasir toko lain; kalau tidak ada yang cocok,
// sembunyikan tombolnya.
function readCashierToken(storeId) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(PREFIX)) continue
      const token = key.slice(PREFIX.length)
      if (!token) continue
      if (storeId == null) return token
      let metaStoreId = null
      try {
        const meta = JSON.parse(localStorage.getItem(key) || 'null')
        metaStoreId = meta?.store_id ?? meta?.stores?.id ?? null
      } catch {
        // Meta rusak: lewati, jangan sampai mengarah ke toko yang salah.
      }
      if (metaStoreId != null && String(metaStoreId) === String(storeId)) {
        return token
      }
    }
  } catch {
    // localStorage bisa diblokir (mode privat / iframe).
  }
  return null
}

const serverSnapshot = () => null

export default function PrintButton({ storeId, receipt }) {
  const router = useRouter()
  const getSnapshot = useCallback(() => readCashierToken(storeId), [storeId])
  const cashierToken = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot)

  return (
    <div
      className="no-print"
      style={{
        display: 'flex',
        gap: '1rem',
        marginTop: '2rem',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      {cashierToken && (
        <button
          type="button"
          onClick={() => router.push(`/c/${cashierToken}`)}
          style={{
            padding: '0.75rem 2rem',
            borderRadius: '99px',
            border: '2px solid var(--border-color)',
            backgroundColor: 'white',
            color: 'var(--text-main)',
            fontWeight: '600',
            cursor: 'pointer',
            fontSize: '1rem',
          }}
        >
          ← Kembali ke Kasir
        </button>
      )}
      <button
        type="button"
        className="btn btn-primary"
        style={{ padding: '0.75rem 2rem', borderRadius: '99px' }}
        onClick={() => window.print()}
      >
        🖨️ Cetak Struk
      </button>
      {storeId && (
        <BluetoothPrinterSelector
          storeId={storeId}
          receipt={receipt}
          className="bluetooth-print"
        />
      )}
    </div>
  )
}
