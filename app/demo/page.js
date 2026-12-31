import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  ChefHat,
  CreditCard,
  PackageCheck,
  PlayCircle,
  QrCode,
  ShoppingCart,
  Users,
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
  description: `Coba ${SITE_NAME} langsung di browser tanpa mendaftar: simulasi layar kasir, dashboard realtime, dapur (KDS), antrean, On the Table, laporan, produk, pengaturan, pelanggan, promo, dan stok.`,
  alternates: { canonical: '/demo' },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: '/demo',
    siteName: SITE_NAME,
    title: `Demo Interaktif | ${SITE_NAME}`,
    description: `Simulasi lengkap ${SITE_NAME}: kasir (POS), dashboard (ringkasan, laporan, produk, pengaturan, pelanggan), dapur (KDS), antrean, On the Table (QR meja), loyalitas, promo, stok — tanpa daftar akun.`,
  },
  twitter: {
    card: 'summary_large_image',
    title: `Demo Interaktif | ${SITE_NAME}`,
    description: `Coba layar kasir, dashboard, dapur, antrean, dan On the Table ${SITE_NAME} lewat simulasi interaktif tanpa daftar akun.`,
  },
}

const HIGHLIGHTS = [
  {
    icon: ShoppingCart,
    tone: 'lp-icon-blue',
    title: 'Kasir (POS) lengkap',
    desc: 'Pilih menu, atur jumlah, promo, loyalitas, pembayaran tunai/QRIS, bukti transfer, kembalian, dan struk digital otomatis.',
  },
  {
    icon: BarChart3,
    tone: 'lp-icon-purple',
    title: 'Dashboard real-time',
    desc: 'Omzet live, filter waktu/metode, laporan harian/bulanan, top produk, performa kasir, split pembayaran, dan download CSV.',
  },
  {
    icon: ChefHat,
    tone: 'lp-icon-amber',
    title: 'Dapur (KDS) & Antrean',
    desc: 'Tiket pesanan masuk otomatis dengan nomor antrean, status pending/done, cetak struk, notifikasi suara, dan filter hari ini.',
  },
  {
    icon: QrCode,
    tone: 'lp-icon-green',
    title: 'On the Table (QR meja)',
    desc: 'Kelola meja, generate QR, pelanggan scan untuk pesan & bayar, service fee, promo, keranjang slide-up, status pembayaran.',
  },
  {
    icon: Users,
    tone: 'lp-icon-pink',
    title: 'Pelanggan & Loyalitas',
    desc: 'Daftar pelanggan, kunjungan, total belanja, diskon otomatis setelah ambang kunjungan, atur ambang & persen.',
  },
  {
    icon: PackageCheck,
    tone: 'lp-icon-teal',
    title: 'Produk, Promo & Stok',
    desc: 'CRUD produk, kategori, gambar, stok; promo harga fix / diskon %, periode aktif, batas per HP; stok otomatis turun.',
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
                Catat transaksi di layar kasir, lalu lihat dashboard, antrean dapur, dan meja
                berubah saat itu juga. Semuanya berjalan di perangkat Anda dengan data contoh —
                tidak ada akun yang dibuat dan tidak ada data yang dikirim ke server.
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
                Enam hal utama yang langsung terlihat di demo ini.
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
                Demo ini fokus pada alur kasir (POS), dashboard (ringkasan, laporan, produk, pengaturan, pelanggan),
                dapur (KDS), antrean, dan On the Table. Di aplikasi asli, setelah Anda mendaftar, tersedia juga:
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
                  Fitur add-on Inventory Gudang (bahan baku, resep, stok opname), paket langganan
                  PRO/Bundle, dan pencairan dana.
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