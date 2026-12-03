'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { countOpnameItems, cancelOpnameSession } from '../../actions'

export function OpnameCountForm({ opnameId, opname, items, ingredients }) {
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const ingredientMap = new Map()
  for (const ing of ingredients) {
    ingredientMap.set(ing.id, ing)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    formData.append('opnameId', opnameId)

    setBusy(true)
    const res = await countOpnameItems(formData)
    setBusy(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Sesi dikirim ke review.')
    router.push('/dashboard/inventory/opname')
    router.refresh()
  }

  const handleCancel = async () => {
    const formData = new FormData()
    formData.append('opnameId', opnameId)
    const res = await cancelOpnameSession(formData)
    setConfirming(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Sesi dibatalkan.')
    router.push('/dashboard/inventory/opname')
    router.refresh()
  }

  return (
    <form action={handleSubmit} className="card" style={{ padding: '1rem' }}>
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
              Stok Fisik (layak pakai)
            </th>
            <th style={{ textAlign: 'right', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
              Sisa Buang (rusak/basi/tumpah)
            </th>
            <th style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
              Kode Alasan (wajib kalau ada selisih)
            </th>
            <th style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
              Catatan
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const ing = ingredientMap.get(item.ingredient_id)
            return (
              <tr key={item.id}>
                <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem' }}>
                  {ing?.name || item.ingredient_id}
                </td>
                <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                  {ing?.unit || 'pcs'}
                </td>
                <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  <input
                    type="number"
                    name={`physical_${item.id}`}
                    min="0"
                    step="1"
                    inputMode="numeric"
                    defaultValue={Number(item.physical_qty ?? 0)}
                    required
                    className="input"
                    style={{ width: '110px' }}
                  />
                </td>
                <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  <input
                    type="number"
                    name={`waste_${item.id}`}
                    min="0"
                    step="1"
                    inputMode="numeric"
                    defaultValue={Number(item.waste_qty ?? 0)}
                    className="input"
                    style={{ width: '110px' }}
                  />
                </td>
                <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  <select
                    name={`reason_${item.id}`}
                    className="input"
                    style={{ width: '160px', fontSize: '0.875rem' }}
                  >
                    <option value="">-</option>
                    <option value="OVER_PORTIONING">Over Portioning</option>
                    <option value="UNRECORDED_WASTE">Unrecorded Waste</option>
                    <option value="UNRECORDED_PURCHASE">Unrecorded Purchase</option>
                    <option value="RECIPE_MISMATCH">Recipe Mismatch</option>
                    <option value="OTHER">Other</option>
                  </select>
                </td>
                <td style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                  <input
                    type="text"
                    name={`notes_${item.id}`}
                    placeholder="Catatan…"
                    className="input"
                    style={{ width: '160px', fontSize: '0.875rem' }}
                  />
                </td>
                <input type="hidden" name="storeId" value="" />
              </tr>
            )
          })}
        </tbody>
      </table>

      <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
        <Button type="submit" disabled={busy}>
          {busy ? 'Mengirim…' : 'Selesai Hitung → Ke Review'}
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={() => setConfirming(true)}
          disabled={busy}
        >
          Batalkan Sesi
        </Button>
      </div>
    </form>

    <ConfirmDialog
      open={confirming}
      title="Batalkan sesi opname?"
      description={
        'Semua data hitung fisik yang sudah diinput akan hilang. Sesi akan dikembalikan ke status Draf.'
      }
      confirmLabel="Ya, batalkan"
      busy={busy}
      onConfirm={handleCancel}
      onClose={() => setConfirming(false)}
    />
  )
}
