import Link from 'next/link'
import { listHref } from '@/lib/listing'

/**
 * Navigasi halaman untuk daftar server-side.
 *
 * Server Component supaya halaman tetap ringan: tidak ada state yang perlu
 * di-hydrate hanya untuk berpindah halaman. URL menyimpan filter yang aktif,
 * jadi tombol kembali browser dan tautan yang dibagikan tetap membuka daftar
 * yang sama.
 */
export default function Pagination({
  pathname,
  params = {},
  page = 1,
  totalPages = 1,
  label = 'Navigasi halaman',
}) {
  if (totalPages <= 1) return null

  return (
    <nav
      aria-label={label}
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        gap: '0.75rem',
        flexWrap: 'wrap',
        marginTop: '1rem',
      }}
    >
      {page > 1 ? (
        <Link href={listHref(pathname, params, page - 1)} className="btn btn-secondary btn-sm">
          Sebelumnya
        </Link>
      ) : (
        <span className="btn btn-secondary btn-sm" aria-disabled="true">Sebelumnya</span>
      )}

      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        Halaman {page} dari {totalPages}
      </span>

      {page < totalPages ? (
        <Link href={listHref(pathname, params, page + 1)} className="btn btn-secondary btn-sm">
          Berikutnya
        </Link>
      ) : (
        <span className="btn btn-secondary btn-sm" aria-disabled="true">Berikutnya</span>
      )}
    </nav>
  )
}
