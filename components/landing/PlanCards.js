import Link from 'next/link'
import { CheckCircle2 } from 'lucide-react'
import {
  PRO_PRICE_IDR,
  PRO_ANNUAL_PRICE_IDR,
  ON_TABLE_ADDON_PRICE_IDR,
  PRO_ON_TABLE_MONTHLY_PRICE_IDR,
  INVENTORY_ADDON_PRICE_IDR,
  PRO_BUNDLE_MONTHLY_PRICE_IDR,
  PRO_BUNDLE_ANNUAL_PRICE_IDR,
} from '@/lib/plan'
import { TRIAL_FEATURES, ON_TABLE_ADDON_FEATURES, PRO_FEATURES, INVENTORY_ADDON_FEATURES, BUNDLE_FEATURES } from '@/lib/plans.content'
import { formatRupiah } from '@/lib/format'

/**
 * Kartu harga, dipakai landing page dan /pricing. Server Component.
 *
 * Harga PRO dibaca dari PRO_PRICE_IDR dan PRO_ANNUAL_PRICE_IDR.
 * Menyediakan opsi bulanan dan tahunan (Rp 990.000/tahun = Rp 82.500/bulan).
 */
export default function PlanCards({ headingLevel: H = 'h3' }) {
  return (
    <div className="lp-plans">
      <article className="lp-plan">
        <span className="lp-plan-tag">UJI COBA</span>
        <H className="lp-plan-price">
          Rp 0 <span className="lp-plan-period">/ 30 hari pertama</span>
        </H>
        <p className="lp-plan-desc">
          Coba semua fitur PRO gratis selama 30 hari. Tanpa kartu kredit dan tanpa
          perpanjangan otomatis — setelah itu putuskan mau berlangganan atau lanjut
          dengan batas 1 kasir.
        </p>

        <ul className="lp-plan-list">
          {TRIAL_FEATURES.map((f) => (
            <FeatureItem key={f.label} feature={f} color="var(--success-color)" />
          ))}
        </ul>

        <Link href="/signup" className="btn btn-secondary lp-plan-cta">
          Mulai Uji Coba 30 Hari
        </Link>
      </article>

      <article className="lp-plan lp-plan-featured">
        <span className="lp-plan-ribbon">HEMAT 17% TAHUNAN</span>
        <span className="lp-plan-tag">PRO</span>
        <H className="lp-plan-price">
          {formatRupiah(PRO_PRICE_IDR)} <span className="lp-plan-period">/ bulan</span>
        </H>
        <p style={{ margin: '-0.25rem 0 0.5rem', fontSize: '0.875rem', color: 'var(--primary-color)', fontWeight: 600 }}>
          Atau {formatRupiah(PRO_ANNUAL_PRICE_IDR)} / tahun (setara {formatRupiah(PRO_ANNUAL_PRICE_IDR / 12)}/bln)
        </p>
        <p className="lp-plan-desc">
          Untuk toko yang sudah punya pegawai dan pelanggan langganan. Tersedia langganan bulanan maupun tahunan, tanpa perpanjangan paksa.
        </p>

        <ul className="lp-plan-list">
          {PRO_FEATURES.map((f) => (
            <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
          ))}
        </ul>

        <Link href="/login?next=/dashboard" className="btn btn-primary lp-plan-cta">
          Berlangganan PRO
        </Link>
        <p className="lp-plan-note">
          Pembayaran dilakukan dari dashboard setelah Anda masuk. Belum punya akun?{' '}
          <Link href="/signup">Daftar gratis dulu</Link> — upgrade bisa kapan saja.
        </p>
      </article>

      <article className="lp-plan">
        <span className="lp-plan-tag">ADD-ON</span>
        <H className="lp-plan-price">
          {formatRupiah(ON_TABLE_ADDON_PRICE_IDR)} <span className="lp-plan-period">/ bulan</span>
        </H>
        <p style={{ margin: '-0.25rem 0 0.5rem', fontSize: '0.875rem', color: 'var(--primary-color)', fontWeight: 600 }}>
          Total PRO + On the Table {formatRupiah(PRO_ON_TABLE_MONTHLY_PRICE_IDR)} / bulan
        </p>
        <p className="lp-plan-desc">
          Tambahan untuk toko F&B yang ingin pelanggan memesan langsung dari meja. Hanya tersedia
          jika langganan PRO aktif.
        </p>

        <ul className="lp-plan-list">
          {ON_TABLE_ADDON_FEATURES.map((f) => (
            <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
          ))}
        </ul>

        <Link href="/login?next=/dashboard/billing" className="btn btn-secondary lp-plan-cta">
          Aktifkan Add-on
        </Link>
        <p className="lp-plan-note">
          Add-on dibeli terpisah dari dashboard dan mengikuti masa aktif langganan PRO.
        </p>
      </article>

      <article className="lp-plan">
        <span className="lp-plan-tag">ADD-ON</span>
        <H className="lp-plan-price">
          {formatRupiah(INVENTORY_ADDON_PRICE_IDR)} <span className="lp-plan-period">/ bulan</span>
        </H>
        <p className="lp-plan-desc">
          Kontrol stok bahan baku, resep (auto-potong saat terjual), dan stok opname untuk kafe/resto.
          Tersedia jika langganan PRO aktif.
        </p>

        <ul className="lp-plan-list">
          {INVENTORY_ADDON_FEATURES.map((f) => (
            <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
          ))}
        </ul>

        <Link href="/login?next=/dashboard/billing" className="btn btn-secondary lp-plan-cta">
          Aktifkan Add-on Inventory
        </Link>
        <p className="lp-plan-note">
          Beli dari halaman Langganan setelah PRO aktif. Menu Bahan Baku langsung
          terbuka begitu pembayaran dikonfirmasi.
        </p>
      </article>

      <article className="lp-plan lp-plan-featured">
        <span className="lp-plan-ribbon">HEMAT {formatRupiah(PRO_PRICE_IDR + ON_TABLE_ADDON_PRICE_IDR + INVENTORY_ADDON_PRICE_IDR - PRO_BUNDLE_MONTHLY_PRICE_IDR)}/BLN</span>
        <span className="lp-plan-tag">BUNDLING</span>
        <H className="lp-plan-price">
          {formatRupiah(PRO_BUNDLE_MONTHLY_PRICE_IDR)} <span className="lp-plan-period">/ bulan</span>
        </H>
        <p style={{ margin: '-0.25rem 0 0.5rem', fontSize: '0.875rem', color: 'var(--primary-color)', fontWeight: 600 }}>
          Atau {formatRupiah(PRO_BUNDLE_ANNUAL_PRICE_IDR)} / tahun (normal {formatRupiah(PRO_PRICE_IDR + ON_TABLE_ADDON_PRICE_IDR + INVENTORY_ADDON_PRICE_IDR)}/bln)
        </p>
        <p className="lp-plan-desc">
          Paket lengkap untuk kafe &amp; restoran rintisan: PRO + On the Table + Inventory Gudang.
        </p>

        <ul className="lp-plan-list">
          {BUNDLE_FEATURES.map((f) => (
            <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
          ))}
        </ul>

        <Link href="/login?next=/dashboard/billing" className="btn btn-primary lp-plan-cta">
          Pilih Paket Bundling
        </Link>
        <p className="lp-plan-note">
          Aktivasi dari dashboard setelah masuk. Belum punya akun?{' '}
          <Link href="/signup">Daftar gratis dulu</Link>.
        </p>
      </article>
    </div>
  )
}

function FeatureItem({ feature, color }) {
  return (
    <li className={feature.soon ? 'lp-plan-item lp-plan-item-soon' : 'lp-plan-item'}>
      <CheckCircle2 size={18} color={feature.soon ? 'var(--text-muted)' : color} aria-hidden="true" />
      <span style={feature.strong ? { fontWeight: 700 } : undefined}>
        {feature.label}
        {feature.soon && <span className="lp-plan-soon-tag">segera</span>}
      </span>
    </li>
  )
}
