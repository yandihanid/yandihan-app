'use client'

import { useState } from 'react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { adjustIngredientStock, deleteIngredient, updateIngredient } from './actions'

function statusBadge(currentQty, minQty) {
  const current = Number(currentQty ?? 0)
  const min = Number(minQty ?? 0)
  if (current <= 0) {
    return <Badge variant="danger">Habis</Badge>
  }
  if (current <= min) {
    return <Badge variant="warning">Sedikit</Badge>
  }
  return <Badge variant="neutral">Aman</Badge>
}

export default function IngredientRow({ ingredient, storeId }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)

  const localName = ingredient.name || ''
  const localUnit = ingredient.unit || 'pcs'
  const localCurrent = String(ingredient.current_qty ?? 0)
  const localMin = String(ingredient.min_qty ?? 0)

  const handleSave = async (event) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    formData.append('ingredientId', ingredient.id)
    formData.append('storeId', storeId || '')

    setBusy(true)
    const res = await updateIngredient(formData)
    setBusy(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`"${ingredient.name}" diperbarui.`)
    setEditing(false)
    // eslint-disable-next-line no-restricted-globals
    location.reload()
  }

  const handleAdjust = async (event) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    formData.append('ingredientId', ingredient.id)
    formData.append('storeId', storeId || '')

    setBusy(true)
    const res = await adjustIngredientStock(formData)
    setBusy(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Stok "${ingredient.name}" disesuaikan.`)
    // eslint-disable-next-line no-restricted-globals
    location.reload()
  }

  const handleDelete = async () => {
    const formData = new FormData()
    formData.append('ingredientId', ingredient.id)
    formData.append('storeId', storeId || '')

    setBusy(true)
    const res = await deleteIngredient(formData)
    setBusy(false)
    setConfirming(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Bahan baku "${ingredient.name}" dihapus.`)
    // eslint-disable-next-line no-restricted-globals
    location.reload()
  }

  return (
    <tr>
      <td>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span>{ingredient.name}</span>
        </div>
      </td>
      <td>{ingredient.unit}</td>
      <td>{Number(ingredient.current_qty ?? 0)}</td>
      <td>{Number(ingredient.min_qty ?? 0)}</td>
      <td>{statusBadge(ingredient.current_qty, ingredient.min_qty)}</td>
      <td>
        <div className="produk-actions">
          {editing ? (
            <form onSubmit={handleSave} className="produk-stock-form">
              <input type="hidden" name="storeId" value={storeId || ''} />
              <input
                type="text"
                name="name"
                defaultValue={localName}
                className="produk-stock-input"
                style={{ width: '120px' }}
              />
              <Button type="submit" variant="secondary" size="sm" disabled={busy}>
                Simpan
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditing(false)}
                disabled={busy}
              >
                Batal
              </Button>
            </form>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)} disabled={busy}>
                Edit
              </Button>
              <form onSubmit={handleAdjust} className="produk-stock-form" style={{ display: 'inline' }}>
                <input type="hidden" name="storeId" value={storeId || ''} />
                <label htmlFor={`adjust-${ingredient.id}`} className="sr-only">
                  Stok baru untuk {ingredient.name}
                </label>
                <input
                  id={`adjust-${ingredient.id}`}
                  type="number"
                  name="newQty"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  defaultValue={ingredient.current_qty ?? 0}
                  className="produk-stock-input"
                  style={{ width: '90px', marginRight: '0.5rem' }}
                />
                <Button type="submit" variant="secondary" size="sm" disabled={busy}>
                  Simpan Stok
                </Button>
              </form>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirming(true)}
                disabled={busy}
              >
                Hapus
              </Button>
            </>
          )}
        </div>

        <ConfirmDialog
          open={confirming}
          title={`Hapus bahan baku "${ingredient.name}"?`}
          description={
            'Bahan baku ini akan hilang dari resep dan stok opname. ' +
            'Transaksi dan riwayat mutasi yang sudah tercatat tetap ada. ' +
            'Tindakan ini tidak bisa dibatalkan.'
          }
          confirmLabel="Ya, hapus"
          busy={busy}
          onConfirm={handleDelete}
          onClose={() => setConfirming(false)}
        />
      </td>
    </tr>
  )
}
