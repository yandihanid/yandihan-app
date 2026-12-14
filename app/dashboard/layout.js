import Link from 'next/link'
import { ExternalLink, LogOut } from 'lucide-react'
import { getMyStore, verifySession } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import { SITE_NAME } from '@/lib/site'
import { isPlatformAdmin } from '@/lib/platform'
import { normalizeTheme } from '@/lib/storeTheme'
import { ToastProvider } from '@/components/ui/Toast'
import DashboardNav from './DashboardNav'

/**
 * Kerangka dashboard.
 *
 * Tiga hal berubah dari versi sebelumnya:
 *
 * 1. `supabase.auth.getUser()` mentah -> `verifySession()` dari DAL. Bukan
 *    karena lebih singkat, tapi karena layout TIDAK ikut re-render saat
 *    navigasi antar rute di bawahnya (Partial Rendering), jadi cek di sini
 *    saja tidak pernah cukup — setiap page dan action punya cek sendiri lewat
 *    DAL yang sama. Cek di layout tetap ada sebagai pagar pertama supaya
 *    pengunjung tanpa sesi tidak melihat kerangka halaman sama sekali.
 *
 * 2. Menu pindah ke <DashboardNav>, island kecil yang memakai usePathname()
 *    untuk state aktif. Sebelumnya kelima tautan sama sekali tidak menunjukkan
 *    halaman mana yang sedang dibuka.
 *
 * 3. Class `.dashboard-container`/`.dashboard-sidebar`/`.sidebar-link` akhirnya
 *    dipakai. CSS-nya sudah ada di globals.css sejak lama termasuk blok
 *    @media (max-width: 768px)-nya, tapi tidak satu pun JSX memakai nama-nama
 *    itu — jadi di HP kelima tombol menumpuk di atas konten. Inline style lama
 *    juga memakai `.btn btn-secondary` lalu mencabut border, background, dan
 *    shadow-nya satu per satu; sekarang tidak ada yang perlu dicabut.
 *
 * ToastProvider dipasang di sini, bukan di root layout: yang memakai toast
 * hanya layar-layar dashboard, dan halaman publik (landing, harga, struk) tidak
 * perlu ikut memuat provider-nya.
 */
export default async function DashboardLayout({ children }) {
  const user = await verifySession('/dashboard')

  // Menu "Pencairan" hanya untuk pengelola platform. Halamannya sendiri
  // juga menolak selain pengelola platform, jadi menu ini hanya kenyamanan.
  const isAdmin = isPlatformAdmin(user)

  // Warna dasar toko. Dashboard memakai warna yang sama dengan link kasir dan
  // halaman pesan meja, jadi pemilik melihat hasilnya persis seperti
  // pelanggan.
  const store = await getMyStore()
  const theme = normalizeTheme(store?.theme_color)

  return (
    <ToastProvider>
      <div className="store-theme" data-store-theme={theme}>
        <div className="flex flex-col min-h-screen">
          {/* Lompat ke konten: pengguna keyboard tidak harus melewati lima
              tautan menu di setiap halaman sebelum sampai ke isinya. */}
          <a href="#konten" className="skip-link">
            Lompat ke konten
          </a>

          <header className="dashboard-header">
            <div className="container flex justify-between items-center">
              <Link href="/dashboard" className="dashboard-brand">
                {SITE_NAME}
              </Link>

              {/* Dua aksi dikelompokkan di kanan. Sebelumnya keduanya adalah
                  flex item terpisah, sehingga justify-between menaruh tombol
                  "Keluar" di tengah header -- jauh dari aksi lain yang
                  serumpun. */}
              <div className="dashboard-header-actions">
                <form action="/auth/signout" method="post">
                  <button type="submit" className="dashboard-signout">
                    <LogOut size={20} aria-hidden="true" />
                    <span className="dashboard-signout-label">Keluar</span>
                  </button>
                </form>

                {store && store.cashier_token && (
                  <Link
                    href={`/c/${store.cashier_token}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost btn-sm dashboard-open-cashier"
                    title="Buka layar kasir di tab baru"
                  >
                    <ExternalLink size={18} aria-hidden="true" />
                    <span className="dashboard-open-cashier-label">Layar Kasir</span>
                  </Link>
                )}
              </div>
            </div>
          </header>

          <div className="container dashboard-container">
            <DashboardNav
              isAdmin={isAdmin}
              inventoryEnabled={hasInventoryFeature(store)}
            />
            <main id="konten" className="dashboard-main">
              {children}
            </main>
          </div>
        </div>
      </div>
    </ToastProvider>
  )
}
