import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import Alert from '@/components/ui/Alert'
import EmptyState from '@/components/ui/EmptyState'
import Button from '@/components/ui/Button'
import {
  createOpnameSession,
  startOpnameSession,
  countOpnameItems,
  cancelOpnameSession,
  approveOpnameSession,
  listOpnameSessions,
} from './actions'

const STATUS_LABEL = {
  DRAFT: 'Draf',
  IN_PROGRESS: 'Dihitung',
  IN_REVIEW: 'Direview',
  APPROVED: 'Disetujui',
  CANCELLED: 'Dibatalkan',
}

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
        <h2>Stok Opname</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melakukan stok opname.
        </Alert>
      </div>
    )
  }

  const { sessions, error } = await listOpnameSessions(store.id)
  if (error) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Stok Opname</h2>
        <Alert variant="error">Gagal memuat sesi opname.</Alert>
      </div>
    )
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '600' }}>Stok Opname</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            State machine: <strong>Draf → Dihitung → Direview → Disetujui</strong>
            (atau Dibatalkan sebelum disetujui).
          </p>
        </div>
        <a href="/dashboard/inventory" className="btn btn-secondary">
          Kembali ke Bahan Baku
        </a>
      </div>

      <section className="card">
        <h3>Sesi Opname Baru</h3>
        <form
          action={createOpnameSession}
          style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}
        >
          <input type="hidden" name="storeId" value={store.id} />
          <FieldWithInput
            id="opname-notes"
            label="Catatan (opsional)"
            placeholder="Misal: Opname akhir bulan"
          />
          <Button type="submit">Buat Sesi</Button>
        </form>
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
                  <OpnameSessionRow
                    key={s.id}
                    session={s}
                    storeId={store.id}
                    onStart={startOpnameSession}
                    onCount={countOpnameItems}
                    onCancel={cancelOpnameSession}
                    onApprove={approveOpnameSession}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={
              <span style={{ fontSize: '32px', ariaHidden: true }}>📋</span>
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

function FieldWithInput({ id, label, placeholder }) {
  return (
    <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: '240px' }}>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} name="notes" placeholder={placeholder} className="input" />
    </div>
  )
}

function statusPill(status) {
  const colors = {
    DRAFT: 'var(--text-muted)',
    IN_PROGRESS: 'var(--primary-color)',
    IN_REVIEW: 'var(--secondary-color)',
    APPROVED: 'var(--success-color)',
    CANCELLED: 'var(--danger-color)',
  }
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '0.2rem 0.6rem',
        borderRadius: '99px',
        fontSize: '0.8rem',
        fontWeight: '600',
        color: colors[status] || 'var(--text-muted)',
        border: `1px solid ${colors[status] || 'var(--text-muted)'}`,
      }}
    >
      {STATUS_LABEL[status] || status}
    </span>
  )
}

function OpnameSessionRow({ session, storeId, onStart, onCount, onCancel, onApprove }) {
  const canStart = session.status === 'DRAFT'
  const canCount = session.status === 'IN_PROGRESS'
  const canCancel = session.status !== 'APPROVED' && session.status !== 'CANCELLED'
  const canApprove = session.status === 'IN_REVIEW'

  return (
    <tr key={session.id}>
      <td>{session.created_at ? new Date(session.created_at).toLocaleString('id-ID') : '-'}</td>
      <td>{statusPill(session.status)}</td>
      <td>{session.started_at ? new Date(session.started_at).toLocaleString('id-ID') : '-'}</td>
      <td>{session.approved_at ? new Date(session.approved_at).toLocaleString('id-ID') : '-'}</td>
      <td style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{session.notes || '-'}</td>
      <td>
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {canStart && (
            <form action={onStart} style={{ display: 'inline' }}>
              <input type="hidden" name="storeId" value={storeId} />
              <input type="hidden" name="opnameId" value={session.id} />
              <Button type="submit" variant="secondary" size="sm">
                Mulai
              </Button>
            </form>
          )}
          {canCount && (
            <a
              href={`/dashboard/inventory/opname/${session.id}/count`}
              className="btn btn-secondary btn-sm"
            >
              Hitung Fisik
            </a>
          )}
          {canApprove && (
            <form action={onApprove} style={{ display: 'inline' }}>
              <input type="hidden" name="storeId" value={storeId} />
              <input type="hidden" name="opnameId" value={session.id} />
              <Button type="submit" variant="primary" size="sm">
                Approve
              </Button>
            </form>
          )}
          {canCancel && (
            <form action={onCancel} style={{ display: 'inline' }}>
              <input type="hidden" name="storeId" value={storeId} />
              <input type="hidden" name="opnameId" value={session.id} />
              <Button type="submit" variant="danger" size="sm">
                Batalkan
              </Button>
            </form>
          )}
        </div>
      </td>
    </tr>
  )
}
