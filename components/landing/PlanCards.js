import Link from 'next/link'
import { Boxes, CheckCircle2, QrCode } from 'lucide-react'
import {
  PRO_PRICE_IDR,
  PRO_ANNUAL_PRICE_IDR,
  ON_TABLE_ADDON_PRICE_IDR,
  PRO_ON_TABLE_MONTHLY_PRICE_IDR,
  INVENTORY_ADDON_PRICE_IDR,
  PRO_BUNDLE_MONTHLY_PRICE_IDR,
  PRO_BUNDLE_ANNUAL_PRICE_IDR,
} from '@/lib/plan'
import {
  TRIAL_FEATURES,
  ON_TABLE_ADDON_FEATURES,
  PRO_FEATURES,
  INVENTORY_ADDON_FEATURES,
  BUNDLE_FEATURES,
} from '@/lib/plans.content'
import { formatRupiah } from '@/lib/format'

/**
 * Kartu harga, dipakai landing page dan /pricing. Server Component.
 *
 * Struktur sengaja dibagi dua:
 *   1. Paket utama (uji coba, PRO, bundling) — yang bisa langsung dipilih.
 *   2. Add-on — hanya informasi, tanpa tombol beli. Add-on tidak bisa dibeli
 *      sebelum PRO aktif; pembeliannya dilakukan dari halaman Langganan di
 *      dashboard. Tombol "Aktifkan Add-on" di sini dulu menyesatkan karena
 *      mengarah ke halaman yang belum tentu punya langganan aktif.
 *
 * Semua harga dibaca dari lib/plan.js supaya tidak ada angka yang menyimpang
 * dari yang benar-benar ditagih.
 */
export default function PlanCards({ headingLevel: H = 'h3' }) {
  const proAnnualSaving = PRO_PRICE_IDR * 12 - PRO_ANNUAL_PRICE_IDR
  const bundleMonthlySaving =
    PRO_PRICE_IDR +
    ON_TABLE_ADDON_PRICE_IDR +
    INVENTORY_ADDON_PRICE_IDR -
    PRO_BUNDLE_MONTHLY_PRICE_IDR
  const bundleAnnualPerMonth = Math.round(PRO_BUNDLE_ANNUAL_PRICE_IDR / 12)

  return (
    <div className="lp-pricing">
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
          <p className="lp-plan-note">
            Tanpa kartu kredit. Tidak ada penagihan otomatis.
          </p>
        </article>

        <article className="lp-plan lp-plan-featured">
          <span className="lp-plan-ribbon">PALING POPULER</span>
          <span className="lp-plan-tag">PRO</span>
          <H className="lp-plan-price">
            {formatRupiah(PRO_PRICE_IDR)} <span className="lp-plan-period">/ bulan</span>
          </H>
          <p className="lp-plan-billing">
            atau <strong>{formatRupiah(PRO_ANNUAL_PRICE_IDR)}</strong> / tahun
            <span className="lp-plan-save">
              hemat {formatRupiah(proAnnualSaving)}
            </span>
          </p>
          <p className="lp-plan-desc">
            Untuk toko yang sudah punya pegawai dan pelanggan langganan. Kasir tanpa
            batas, loyalitas, dan laporan lanjutan. Tanpa perpanjangan paksa.
          </p>

          <ul className="lp-plan-list">
            {PRO_FEATURES.map((f) => (
              <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
            ))}
          </ul>

          <Link href="/login?next=/dashboard/billing" className="btn btn-primary lp-plan-cta">
            Mulai Berlangganan PRO
          </Link>
          <p className="lp-plan-note">
            Pembayaran dari dashboard setelah masuk. Belum punya akun?{' '}
            <Link href="/signup">Daftar gratis dulu</Link>.
          </p>
        </article>

        <article className="lp-plan lp-plan-bundle">
          <span className="lp-plan-ribbon">PALING HEMAT</span>
          <span className="lp-plan-tag">BUNDLING</span>
          <H className="lp-plan-price">
            {formatRupiah(PRO_BUNDLE_MONTHLY_PRICE_IDR)}{' '}
            <span className="lp-plan-period">/ bulan</span>
          </H>
          <p className="lp-plan-billing">
            atau <strong>{formatRupiah(PRO_BUNDLE_ANNUAL_PRICE_IDR)}</strong> / tahun
            <span className="lp-plan-save">
              setara {formatRupiah(bundleAnnualPerMonth)}/bln
            </span>
          </p>
          <p className="lp-plan-desc">
            PRO + On the Table + Inventory Gudang dalam satu pembayaran. Hemat{' '}
            {formatRupiah(bundleMonthlySaving)}/bulan dibanding beli satuan.
          </p>

          <ul className="lp-plan-list">
            {BUNDLE_FEATURES.map((f) => (
              <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
            ))}
          </ul>

          <Link href="/login?next=/dashboard/billing" className="btn btn-primary lp-plan-cta">
            Ambil Paket Bundling
          </Link>
          <p className="lp-plan-note">
            Satu pembayaran untuk ketiganya. Belum punya akun?{' '}
            <Link href="/signup">Daftar gratis dulu</Link>.
          </p>
        </article>
      </div>

      <section className="lp-addons" aria-labelledby="lp-addons-title">
        <div className="lp-addons-head">
          <div>
            <span className="lp-plan-tag">ADD-ON OPSIONAL</span>
            <h3 id="lp-addons-title" className="lp-addons-title">
              Tambahan setelah PRO aktif
            </h3>
          </div>
          <p className="lp-addons-sub">
            Add-on tidak dibeli dari halaman ini. Setelah berlangganan PRO, buka{' '}
            <strong>Langganan</strong> di dashboard untuk mengaktifkan add-on yang
            dibutuhkan. Ingin keduanya sekaligus? Pilih paket bundling di atas.
          </p>
        </div>

        <div className="lp-addons-grid">
          <article className="lp-addon-card">
            <div className="lp-addon-head">
              <span className="lp-addon-icon" aria-hidden="true">
                <QrCode size={20} />
              </span>
              <div>
                <h4 className="lp-addon-title">On the Table</h4>
                <p className="lp-addon-price">
                  {formatRupiah(ON_TABLE_ADDON_PRICE_IDR)}
                  <span> / bulan</span>
                </p>
              </div>
            </div>

            <ul className="lp-plan-list">
              {ON_TABLE_ADDON_FEATURES.map((f) => (
                <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
              ))}
            </ul>

            <p className="lp-addon-note">
              Butuh PRO aktif. Total PRO + On the Table{' '}
              {formatRupiah(PRO_ON_TABLE_MONTHLY_PRICE_IDR)}/bulan. Aktif 30 hari per
              pembelian.
            </p>
          </article>

          <article className="lp-addon-card">
            <div className="lp-addon-head">
              <span className="lp-addon-icon" aria-hidden="true">
                <Boxes size={20} />
              </span>
              <div>
                <h4 className="lp-addon-title">Inventory Gudang</h4>
                <p className="lp-addon-price">
                  {formatRupiah(INVENTORY_ADDON_PRICE_IDR)}
                  <span> / bulan</span>
                </p>
              </div>
            </div>

            <ul className="lp-plan-list">
              {INVENTORY_ADDON_FEATURES.map((f) => (
                <FeatureItem key={f.label} feature={f} color="var(--primary-color)" />
              ))}
            </ul>

            <p className="lp-addon-note">
              Butuh PRO aktif. Menu Bahan Baku, resep, dan stok opname langsung terbuka
              setelah pembayaran dikonfirmasi.
            </p>
          </article>
        </div>
      </section>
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
