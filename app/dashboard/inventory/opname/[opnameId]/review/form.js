'use client'

import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { approveOpnameSession } from '../../actions'

export function ReviewForm({ storeId, opnameId, opname, items, ingredients }) {
  const router = useRouter()
  const toast = useToast()
  // useActionState memanggil action(prevState, formData), sedangkan
  // approveOpnameSession hanya menerima formData. Wrapper ini menjembatani
  // keduanya (kalau tidak, formData yang diterima action adalah prevState).
  const [state, formAction, pending] = useActionState(
    async (_prev, formData) => approveOpnameSession(formData),
    null
  )
  const redirected = useRef(false)

  const ingredientMap = new Map()
  for (const ing of ingredients) {
    ingredientMap.set(ing.id, ing)
  }

  useEffect(() => {
    if (redirected.current) return
    if (state?.error) {
      toast.error(state.error)
      return
    }
    if (state?.success) {
      redirected.current = true
      toast.success('Sesi opname disetujui dan stok telah diposting.')
      router.push('/dashboard/inventory/opname')
      router.refresh()
    }
  }, [state, toast, router])

  const canApprove = opname.status === 'IN_REVIEW'

  return (
    <form action={formAction}>
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="opnameId" value={opnameId} />

      {state?.error && <Alert variant="error">{state.error}</Alert>}

      <div className="table-scroll">
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1rem' }}>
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
                Variance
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
              const missingReason = variance !== 0 && !item.reason_code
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
                  <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem', color: missingReason ? 'var(--danger-color)' : 'inherit' }}>
                    {item.reason_code || (missingReason ? 'wajib diisi' : '-')}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <Button type="submit" variant="primary" disabled={pending || !canApprove}>
          {pending ? 'Memproses…' : 'Approve & Posting Stok'}
        </Button>
        <Button href="/dashboard/inventory/opname" variant="ghost" size="sm">
          Kembali
        </Button>
      </div>

      {!canApprove && (
        <p style={{ marginTop: '0.5rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
          Approve hanya tersedia pada status Direview (IN_REVIEW).
        </p>
      )}
    </form>
  )
}
