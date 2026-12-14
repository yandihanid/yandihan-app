'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BarChart3,
  Boxes,
  ChefHat,
  CreditCard,
  Ellipsis,
  LayoutDashboard,
  Lock,
  Package,
  QrCode,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react'

/**
 * Navigasi dashboard. Satu-satunya alasan komponen ini client: usePathname()
 * dan menu "Lainnya" di layar kecil.
 *
 * Di desktop semua menu tampil sebagai sidebar. Di bawah 768px hanya empat
 * menu utama + tombol "Lainnya" yang muat di bilah bawah; sisanya dibuka
 * sebagai bottom sheet. Sebelumnya sembilan menu dipaksa dalam satu baris,
 * sehingga tiap tombol tinggal ~36px -- di bawah target sentuh 44px.
 *
 * State aktif dipakai dua kali dengan cara berbeda supaya tidak bergantung pada
 * warna saja (WCAG 1.4.1): `aria-current="page"` untuk pembaca layar, dan
 * atribut yang sama dipakai sebagai selector CSS untuk latar + garis penanda.
 *
 * Kenapa bukan `pathname.startsWith(href)` untuk semuanya: '/dashboard' adalah
 * prefix dari semua href lain, jadi startsWith membuat "Ringkasan" ikut aktif
 * di setiap halaman. Item root dicocokkan persis, sisanya dengan prefix supaya
 * rute anak (misal /dashboard/produk/123) tetap menyalakan induknya.
 */
const MENU = [
  { href: '/dashboard', label: 'Ringkasan', icon: LayoutDashboard, exact: true, primary: true },
  { href: '/dashboard/laporan', label: 'Laporan', icon: BarChart3, primary: true },
  { href: '/dashboard/produk', label: 'Produk', icon: Package, primary: true },
  { href: '/dashboard/inventory', label: 'Bahan Baku', icon: Boxes, addon: 'inventory' },
  { href: '/dashboard/kitchen', label: 'Dapur', icon: ChefHat, primary: true },
  { href: '/dashboard/pelanggan', label: 'Pelanggan', icon: Users },
  { href: '/dashboard/on-the-table', label: 'On the Table', icon: QrCode },
  { href: '/dashboard/billing', label: 'Langganan', icon: CreditCard },
  { href: '/dashboard/settings', label: 'Pengaturan', icon: Settings },
]

function isActive(pathname, { href, exact }) {
  if (exact) return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}

export default function DashboardNav({ isAdmin, inventoryEnabled = false }) {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const triggerRef = useRef(null)
  const sheetRef = useRef(null)
  const closeRef = useRef(null)

  const menus = isAdmin
    ? [
        ...MENU,
        {
          href: '/dashboard/pencairan',
          label: 'Pencairan',
          icon: Wallet,
        },
      ]
    : MENU

  const secondaryItems = menus.filter((item) => !item.primary)
  const secondaryActive = secondaryItems.some((item) => isActive(pathname, item))

  // Kunci scroll halaman selama sheet terbuka, pindahkan fokus ke dalam sheet,
  // jebak Tab di sana, dan kembalikan fokus ke tombol "Lainnya" saat ditutup.
  // Tanpa ini, sheet terlihat seperti dialog tetapi pengguna keyboard masih
  // bisa menab ke tautan di belakang overlay.
  useEffect(() => {
    if (!moreOpen) return

    const previousOverflow = document.body.style.overflow
    const previouslyFocused = document.activeElement

    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMoreOpen(false)
        return
      }
      if (event.key !== 'Tab' || !sheetRef.current) return

      const focusable = Array.from(
        sheetRef.current.querySelectorAll(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      )
      if (focusable.length === 0) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      if (previouslyFocused instanceof HTMLElement && document.contains(previouslyFocused)) {
        previouslyFocused.focus()
      }
    }
  }, [moreOpen])

  return (
    <>
      <nav className="dashboard-sidebar" aria-label="Menu dashboard">
        {/* Urutan desktop dipertahankan; di layar kecil tautan sekunder
            disembunyikan lewat CSS dan dipindahkan ke sheet "Lainnya". */}
        {menus.map((item) => {
          const { href, label, icon: Icon } = item
          const active = isActive(pathname, item)
          // Add-on Inventory: menu tetap terlihat supaya bisa ditemukan, tetapi
          // sebelum dibayar diarahkan ke halaman Langganan dan diberi ikon kunci.
          const locked = item.addon === 'inventory' && !inventoryEnabled
          return (
            <Link
              key={href}
              href={locked ? '/dashboard/billing?addon=inventory' : href}
              className={`sidebar-link${item.primary ? '' : ' sidebar-link--secondary'}`}
              aria-current={active ? 'page' : undefined}
              aria-label={locked ? `${label} (add-on belum aktif)` : undefined}
              title={locked ? 'Aktifkan add-on Inventory Gudang dari halaman Langganan' : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="sidebar-label">{label}</span>
              {locked && <Lock size={14} aria-hidden="true" />}
            </Link>
          )
        })}

        {secondaryItems.length > 0 && (
          <button
            ref={triggerRef}
            type="button"
            className="sidebar-link sidebar-more"
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            aria-controls="dashboard-more-menu"
            aria-current={secondaryActive ? 'page' : undefined}
            aria-label={secondaryActive ? 'Menu lainnya, halaman aktif ada di dalam' : 'Menu lainnya'}
            onClick={() => setMoreOpen(true)}
          >
            <Ellipsis size={18} aria-hidden="true" />
            <span className="sidebar-label">Lainnya</span>
          </button>
        )}
      </nav>

      {moreOpen && (
        <div
          className="dashboard-sheet-overlay"
          onClick={() => setMoreOpen(false)}
        >
          <div
            ref={sheetRef}
            id="dashboard-more-menu"
            className="dashboard-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Menu lainnya"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dashboard-sheet-head">
              <span>Menu lainnya</span>
              <button
                ref={closeRef}
                type="button"
                className="dashboard-sheet-close"
                onClick={() => setMoreOpen(false)}
                aria-label="Tutup menu"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="dashboard-sheet-list">
              {secondaryItems.map((item) => {
                const { href, label, icon: Icon } = item
                const active = isActive(pathname, item)
                const locked = item.addon === 'inventory' && !inventoryEnabled
                return (
                  <Link
                    key={href}
                    href={locked ? '/dashboard/billing?addon=inventory' : href}
                    className="sidebar-link"
                    aria-current={active ? 'page' : undefined}
                    aria-label={locked ? `${label} (add-on belum aktif)` : undefined}
                    onClick={() => setMoreOpen(false)}
                  >
                    <Icon size={20} aria-hidden="true" />
                    <span>{label}</span>
                    {locked && <Lock size={16} aria-hidden="true" />}
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
