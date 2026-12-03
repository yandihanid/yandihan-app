'use client'

import { useEffect, useState } from 'react'
import Alert from '@/components/ui/Alert'
import { useToast } from '@/components/ui/Toast'
import Button from '@/components/ui/Button'
import {
  getOpnameDetail,
  approveOpnameSession,
} from '../../actions'

// Halaman Rekonsiliasi + Approve untuk satu sesi opname.
// Ditampilkan system_qty (sistem), physical_qty (hitung fisik), waste_qty,
// variance_qty (otomatis), dan reason_code (wajib kalau ada selisih).
// Tombol Approve hanya untuk pemilik toko yang login.

export default function OpnameReviewPage({ params }) {
  const toast = useToast()
  const opnameId = String(params?.opnameId || '')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!opnameId) return
    let cancelled = false
    getOpnameDetail(opnameId)
      .then((json) => {
        if (cancelled) return
        if (json.opnameError) {
          setError(json.opnameError)
        } else {
          setData({ opname: json.opname, items: json.items, ingredients: json.ingredients })
        }
      })
      .catch((err) => {
        if (cancelled) return
        setError('Gagal memuat detail opname: ' + (err?.message ?? String(err)))
      })
    return () => { cancelled = true }
  }, [opnameId])

  if (error) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Rekonsiliasi Opname</h2>
        <Alert variant="error">{error}</Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Rekonsiliasi Opname</h2>
        <p>Memuat…</p>
      </div>
    )
  }

  const { opname, items, ingredients } = data
  const ingredientMap = new Map()
  for (const ing of ingredients) {
    ingredientMap.set(ing.id, ing)
  }

  const handleApprove = async () => {
    const formData = new FormData()
    formData.append('opnameId', opnameId)

    setBusy(true)
    const res = await approveOpnameSession(formData)
    setBusy(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Sesi opname disetujui dan stok telah diposting.')
    // eslint-disable-next-line no-restricted-globals
    location.reload()
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <h2 style={{ fontSize: '1.5rem', fontWeight: '600' }}>Rekonsiliasi & Approve</h2>
      <p style={{ color: 'var(--text-muted)' }}>
        Sesi <strong>{opname.status}</strong> · Bandingkan stok sistem dengan
        stok fisik. Approve akan memperbarui stok bahan baku secara permanen.
      </p>

      {items.length ? (
        <div className="card" style={{ padding: '1rem' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  Bahan Baku
                </th>
                <th style={{ textAlign: 'right', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  Satuan
                </th>
                <th style={{ textAlign: 'right', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  System Qty (Sistem)
                </th>
                <th style={{ textAlign: 'right', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  Physical Qty (Fisik)
                </th>
                <th style={{ textAlign: 'right', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  Waste Qty
                </th>
                <th style={{ textAlign: 'right', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  Variance (Fisik − Sistem)
                </th>
                <th style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  Kode Alasan
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const ing = ingredientMap.get(item.ingredient_id)
                const variance = Number(item.variance_qty ?? 0)
                return (
                  <tr key={item.id}>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                      {ing?.name || item.ingredient_id}
                    </td>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                      {ing?.unit || 'pcs'}
                    </td>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                      {Number(item.system_qty ?? 0)}
                    </td>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                      {Number(item.physical_qty ?? 0)}
                    </td>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                      {Number(item.waste_qty ?? 0)}
                    </td>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem', fontWeight: variance !== 0 ? '600' : '400', color: variance !== 0 ? 'var(--danger-color)' : 'inherit' }}>
                      {variance}
                    </td>
                    <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                      {item.reason_code || (variance !== 0 ? '<wajib diisi>' : '-')}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
            <Button
              type="button"
              variant="primary"
              onClick={handleApprove}
              disabled={busy || opname.status !== 'IN_REVIEW'}
            >
              {busy ? 'Memproses…' : 'Approve & Posting Stok'}
            </Button>
            <Button href="/dashboard/inventory/opname" variant="ghost" size="sm">
              Kembali
            </Button>
          </div>

          {opname.status !== 'IN_REVIEW' && (
            <p style={{ marginTop: '0.5rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Approve hanya tersedia pada status Direview.
            </p>
          )}
        </div>
      ) : (
        <Alert variant="info">Tidak ada item opname untuk direview.</Alert>
      )}
    </div>
  )
}
