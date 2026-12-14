import Link from 'next/link'
import { verifySession, getMyStore } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import InventoryLocked from '../InventoryLocked'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import OpnameCreateForm from './OpnameCreateForm'
import OpnameSessionRow from './OpnameSessionRow'
import { listOpnameSessions } from './actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Stok Opname',
}

export default async function OpnamePage() {
  await verifySession('/dashboard/inventory/opname')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Stok Opname</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melakukan stok opname.
        </Alert>
      </div>
    )
  }

  if (!hasInventoryFeature(store)) return <InventoryLocked />

  const { sessions, error } = await listOpnameSessions(store.id)
  if (error) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Stok Opname</h2>
        <Alert variant="error">
          Gagal memuat sesi opname. Pastikan migrasi 0025, 0026, dan 0027 sudah dijalankan.
        </Alert>
      </div>
    )
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 className="dashboard-page-title">Stok Opname</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Mulai dari draf, hitung stok fisik, ajukan review, lalu setujui.
            Sesi bisa dibatalkan sebelum disetujui.
          </p>
        </div>
        <Link href="/dashboard/inventory" className="btn btn-secondary">
          Kembali ke Bahan Baku
        </Link>
      </div>

      <section className="card">
        <h3>Sesi Opname Baru</h3>
        <OpnameCreateForm storeId={store.id} />
      </section>

      <section className="card">
        <h3>Daftar Sesi Opname</h3>
        {sessions.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Tanggal Dibuat</th>
                  <th>Status</th>
                  <th>Mulai</th>
                  <th>Disetujui</th>
                  <th>Catatan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <OpnameSessionRow key={s.id} session={s} storeId={store.id} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={
              <span aria-hidden="true" style={{ fontSize: '32px' }}>📋</span>
            }
            title="Belum ada sesi opname"
          >
            Buat sesi opname pertama lewat form di atas.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
