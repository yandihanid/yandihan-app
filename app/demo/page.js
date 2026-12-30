import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  ChefHat,
  PackageCheck,
  PlayCircle,
  ShoppingCart,
} from 'lucide-react'
import SiteHeader from '@/components/landing/SiteHeader'
import SiteFooter from '@/components/landing/SiteFooter'
import DemoApp from '@/components/demo/DemoApp'
import { SITE_NAME } from '@/lib/site'

/**
 * Halaman /demo.
 *
 * Server Component supaya metadata/SEO tetap bisa diekspor; semua
 * interaktivitas ada di island DemoApp. Halaman ini tidak menyentuh Supabase,
 * Xendit, atau API internal sama sekali -- seluruh datanya data contoh di
 * memori browser, jadi tidak butuh env atau login untuk dibuka.
 */
export const metadata = {
  title: 'Demo Interaktif',
  description: `Coba ${SITE_NAME} langsung di browser tanpa mendaftar: simulasi layar kasir, dashboard realtime, dan layar dapur dengan data contoh.`,
  alternates: { canonical: '/demo' },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: '/demo',
    siteName: SITE_NAME,
    title: `Demo Interaktif | ${SITE_NAME}`,
    description: `Coba layar kasir, dashboard, dan dapur ${SITE_NAME} lewat simulasi interaktif tanpa daftar akun.`,
  },
  twitter: {
    card: 'summary_large_image',
    title: `Demo Interaktif | ${SITE_NAME}`,
    description: `Simulasi layar kasir, dashboard, dan dapur ${SITE_NAME} tanpa daftar akun.`,
  },
}

const HIGHLIGHTS = [
  {
    icon: ShoppingCart,
    tone: 'lp-icon-blue',
    title: 'Kasir cepat',
    desc: 'Pilih menu, atur jumlah, hitung kembalian, lalu lihat struk digital yang terbentuk otomatis.',
  },
  {
    icon: PackageCheck,
    tone: 'lp-icon-green',
    title: 'Stok berkurang otomatis',
    desc: 'Setiap transaksi yang dibayar langsung mengurangi stok produk dan memperbarui daftar stok menipis.',
  },
  {
    icon: BarChart3,
    tone: 'lp-icon-purple',
    title: 'Dashboard ikut berubah',
    desc: 'Omzet, jumlah transaksi, grafik kategori, dan daftar transaksi terbaru diperbarui saat itu juga.',
  },
  {
    icon: ChefHat,
    tone: 'lp-icon-amber',
    title: 'Antrean dapur (KDS)',
    desc: 'Pesanan baru masuk sebagai tiket dengan nomor antrean, lalu bisa ditandai selesai dari layar dapur.',
  },
]

export default function DemoPage() {
  return (
    <div className="lp-page">
      <SiteHeader />

      <main className="lp-main">
        <section className="lp-section lp-demo-hero" aria-labelledby="demo-title">
          <div className="lp-inner">
            <div className="lp-section-head">
              <span className="lp-badge">
                <PlayCircle size={15} aria-hidden="true" />
                Demo interaktif — tanpa daftar
              </span>
              <h1 id="demo-title" className="lp-section-title lp-demo-title">
                Coba {SITE_NAME} langsung di browser
              </h1>
              <p className="lp-section-sub">
                Catat transaksi di layar kasir, lalu lihat dashboard dan antrean dapur berubah
                saat itu juga. Semuanya berjalan di perangkat Anda dengan data contoh — tidak
                ada akun yang dibuat dan tidak ada data yang dikirim ke server.
              </p>
            </div>

            <DemoApp />
          </div>
        </section>

        <section
          className="lp-section lp-section-alt"
          aria-labelledby="demo-highlights-title"
        >
          <div className="lp-inner">
            <div className="lp-section-head">
              <h2 id="demo-highlights-title" className="lp-section-title">
                Yang bisa Anda coba
              </h2>
              <p className="lp-section-sub">
                Empat hal yang langsung terlihat di demo ini.
              </p>
            </div>

            <div className="lp-grid">
              {HIGHLIGHTS.map(({ icon: Icon, tone, title, desc }) => (
                <article key={title} className="lp-tile lp-lift">
                  <span className={`lp-icon ${tone}`} aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <h3 className="lp-tile-title">{title}</h3>
                  <p className="lp-tile-desc">{desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="demo-honest-title">
          <div className="lp-inner">
            <div className="lp-demo-note">
              <h2 id="demo-honest-title">Apa yang belum disimulasikan?</h2>
              <p>
                Demo ini fokus pada alur kasir, dashboard, dan dapur. Di aplikasi asli,
                setelah Anda mendaftar, tersedia juga:
              </p>
              <ul>
                <li>
                  Login pemilik dan akun kasir dengan username &amp; kata sandi, plus tautan
                  kasir khusus milik toko Anda.
                </li>
                <li>
                  Pembayaran QRIS/transfer lewat Xendit dengan status yang dikonfirmasi server,
                  bukan langsung dianggap lunas.
                </li>
                <li>
                  Mode offline kasir: transaksi dan bukti transfer tersimpan di perangkat lalu
                  tersinkron otomatis saat online kembali.
                </li>
                <li>
                  Add-on On the Table (QR meja), Inventory Gudang (bahan baku, resep, stok
                  opname), program loyalitas pelanggan, dan laporan lanjutan.
                </li>
              </ul>
              <p>
                Data di demo tidak disimpan. Muat ulang halaman atau tekan Reset Demo untuk
                kembali ke contoh awal.
              </p>
            </div>
          </div>
        </section>

        <section className="lp-cta-band" aria-labelledby="demo-cta-title">
          <div className="lp-inner">
            <h2 id="demo-cta-title" className="lp-cta-title">
              Siap mencoba dengan data toko Anda sendiri?
            </h2>
            <p className="lp-cta-sub">
              Buat akun, tambahkan produk pertama, lalu kirim tautan kasir ke HP. Uji coba 30
              hari membuka semua fitur PRO, tanpa kartu kredit.
            </p>
            <div className="lp-cta-actions">
              <Link href="/signup" className="btn btn-primary btn-lg">
                Mulai Uji Coba 30 Hari
                <ArrowRight size={20} aria-hidden="true" />
              </Link>
              <Link href="/pricing" className="btn btn-secondary btn-lg">
                Lihat Harga
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
