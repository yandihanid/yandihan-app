import Link from 'next/link'
import { INVENTORY_ADDON_PRICE_IDR } from '@/lib/plan'
import { formatRupiah } from '@/lib/format'

/**
 * Gerbang tampilan untuk add-on Inventory Gudang.
 *
 * Dipakai semua halaman /dashboard/inventory* supaya tautan lama atau URL
 * langsung tidak membuka fitur yang belum dibayar. Server action punya
 * pemeriksaan sendiri lewat requireInventoryAccess() di lib/dal.js, jadi
 * komponen ini murni untuk pengalaman pengguna.
 */
export default function InventoryLocked() {
  return (
    <div className="animate-fade-in" style={{ padding: '1rem' }}>
      <section className="card" style={{ maxWidth: 640, margin: '2rem auto', textAlign: 'center' }}>
        <h2 className="dashboard-page-title" style={{ marginBottom: '0.5rem' }}>
          Fitur Inventory Gudang Terkunci
        </h2>
        <p style={{ color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Menu Bahan Baku, resep, kartu stok, dan stok opname tersedia sebagai
          add-on paket PRO. Aktifkan add-on sebesar{' '}
          <strong>{formatRupiah(INVENTORY_ADDON_PRICE_IDR)} / bulan</strong> untuk
          membuka seluruh fitur inventory, termasuk pemotongan stok otomatis saat
          produk terjual.
        </p>
        <Link
          href="/dashboard/billing?addon=inventory"
          style={{
            display: 'inline-block',
            marginTop: '1rem',
            padding: '0.75rem 1.25rem',
            borderRadius: '99px',
            backgroundColor: 'var(--primary-color)',
            color: '#fff',
            fontWeight: 700,
            textDecoration: 'none',
          }}
        >
          Aktifkan Add-on Inventory
        </Link>
      </section>
    </div>
  )
}
