'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { startOpnameSession, cancelOpnameSession } from './actions'

const STATUS_LABEL = {
  DRAFT: 'Draf',
  IN_PROGRESS: 'Dihitung',
  IN_REVIEW: 'Direview',
  APPROVED: 'Disetujui',
  CANCELLED: 'Dibatalkan',
}

const STATUS_COLOR = {
  DRAFT: 'var(--text-muted)',
  IN_PROGRESS: 'var(--primary-color)',
  IN_REVIEW: 'var(--secondary-color)',
  APPROVED: 'var(--success-color)',
  CANCELLED: 'var(--danger-color)',
}

function statusPill(status) {
  const color = STATUS_COLOR[status] || 'var(--text-muted)'
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '0.2rem 0.6rem',
        borderRadius: '99px',
        fontSize: '0.8rem',
        fontWeight: '600',
        color,
        border: `1px solid ${color}`,
      }}
    >
      {STATUS_LABEL[status] || status}
    </span>
  )
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString('id-ID') : '-'
}

export default function OpnameSessionRow({ session, storeId }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const canStart = session.status === 'DRAFT'
  const canCount = session.status === 'IN_PROGRESS'
  const canReview = session.status === 'IN_REVIEW'
  const canCancel = session.status !== 'APPROVED' && session.status !== 'CANCELLED'

  const handleStart = async () => {
    const formData = new FormData()
    formData.append('storeId', storeId)
    formData.append('opnameId', session.id)

    setBusy(true)
    const res = await startOpnameSession(formData)
    setBusy(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Sesi dimulai. Silakan hitung fisik.')
    router.refresh()
  }

  const handleCancel = async () => {
    const formData = new FormData()
    formData.append('storeId', storeId)
    formData.append('opnameId', session.id)

    setBusy(true)
    const res = await cancelOpnameSession(formData)
    setBusy(false)
    setConfirming(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Sesi dibatalkan.')
    router.refresh()
  }

  return (
    <tr>
      <td>{formatDate(session.created_at)}</td>
      <td>{statusPill(session.status)}</td>
      <td>{formatDate(session.started_at)}</td>
      <td>{formatDate(session.approved_at)}</td>
      <td style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{session.notes || '-'}</td>
      <td>
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {canStart && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleStart}
              disabled={busy}
            >
              {busy ? 'Memulai…' : 'Mulai'}
            </Button>
          )}
          {canCount && (
            <a
              href={`/dashboard/inventory/opname/${session.id}/count`}
              className="btn btn-secondary btn-sm"
            >
              Hitung Fisik
            </a>
          )}
          {canReview && (
            <a
              href={`/dashboard/inventory/opname/${session.id}/review`}
              className="btn btn-primary btn-sm"
            >
              Review & Approve
            </a>
          )}
          {canCancel && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => setConfirming(true)}
              disabled={busy}
            >
              Batalkan
            </Button>
          )}
        </div>

        <ConfirmDialog
          open={confirming}
          title="Batalkan sesi opname?"
          description={
            'Sesi ini akan ditandai Dibatalkan dan tidak bisa dilanjutkan. ' +
            'Data hitung fisik yang sudah diinput tidak akan diposting ke stok.'
          }
          confirmLabel="Ya, batalkan"
          busy={busy}
          onConfirm={handleCancel}
          onClose={() => setConfirming(false)}
        />
      </td>
    </tr>
  )
}
