'use client'

import { useState } from 'react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { deleteRecipe, updateRecipe } from './actions'

function modeBadge(mode) {
  return mode === 'RECIPE' ? (
    <Badge variant="neutral">Resep</Badge>
  ) : (
    <Badge variant="neutral">Satuan / Titipan</Badge>
  )
}

export default function RecipeRow({ product, recipes = [], ingredients = [], storeId }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [confirmRecipeId, setConfirmRecipeId] = useState(null)

  const ingredientMap = new Map()
  for (const ing of ingredients) {
    ingredientMap.set(ing.id, ing)
  }

  const handleUpdate = async (event, recipeId) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    formData.append('recipeId', recipeId)
    formData.append('storeId', storeId || '')

    setBusy(true)
    const res = await updateRecipe(formData)
    setBusy(false)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Resep diperbarui.')
    // eslint-disable-next-line no-restricted-globals
    location.reload()
  }

  const handleDelete = async (recipeId) => {
    const formData = new FormData()
    formData.append('recipeId', recipeId)
    formData.append('productId', product.id)
    formData.append('storeId', storeId || '')

    setBusy(true)
    const res = await deleteRecipe(formData)
    setBusy(false)
    setConfirming(false)
    setConfirmRecipeId(null)

    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Resep dihapus.')
    // eslint-disable-next-line no-restricted-globals
    location.reload()
  }

  return (
    <tr>
      <td>
        <span style={{ fontWeight: 500 }}>{product.name}</span>
      </td>
      <td>{modeBadge(product.stock_mode)}</td>
      <td>
        {product.stock_mode === 'RECIPE' ? (
          <span style={{ color: 'var(--text-muted)' }}>—</span>
        ) : (
          Number(product.stock ?? 0)
        )}
      </td>
      <td>
        {recipes.length ? (
          <ul style={{ margin: 0, paddingLeft: '1rem', fontSize: '0.875rem' }}>
            {recipes.map((r) => {
              const ing = ingredientMap.get(r.ingredient_id)
              return (
                <li key={r.id} style={{ marginBottom: '0.25rem' }}>
                  {ing?.name || '-'}: {Number(r.qty_per_portion)} {r.unit}
                </li>
              )
            })}
          </ul>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>-</span>
        )}
      </td>
      <td>
        <div className="produk-actions">
          {recipes.length ? (
            recipes.map((recipe) => {
              const ing = ingredientMap.get(recipe.ingredient_id)
              return (
                <div key={recipe.id} style={{ marginBottom: '0.5rem' }}>
                  <form
                    onSubmit={(e) => handleUpdate(e, recipe.id)}
                    className="produk-stock-form"
                    style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}
                  >
                    <input type="hidden" name="storeId" value={storeId || ''} />
                    <input
                      type="number"
                      name="qtyPerPortion"
                      min="0.001"
                      step="0.001"
                      inputMode="decimal"
                      defaultValue={Number(recipe.qty_per_portion)}
                      className="produk-stock-input"
                      style={{ width: '70px' }}
                    />
                    <select
                      name="unit"
                      defaultValue={recipe.unit}
                      className="input"
                      style={{ width: '80px', fontSize: '0.875rem' }}
                    >
                      <option value="gram">gram</option>
                      <option value="ml">ml</option>
                      <option value="pcs">pcs</option>
                      <option value="ekor">ekor</option>
                    </select>
                    <Button type="submit" variant="secondary" size="sm" disabled={busy}>
                      Simpan
                    </Button>
                  </form>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setConfirmRecipeId(recipe.id)
                      setConfirming(true)
                    }}
                    disabled={busy}
                  >
                    Hapus {ing?.name || ''}
                  </Button>
                </div>
              )
            })
          ) : (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Belum ada resep
            </span>
          )}
        </div>

        {confirming && confirmRecipeId && (
          <ConfirmDialog
            open={confirming}
            title={`Hapus resep "${ingredientMap.get(confirmRecipeId)?.name || ''}" dari "${product.name}"?`}
            description={
              'Menghapus resep berarti stok bahan baku tidak lagi terpotong ' +
              'otomatis saat produk ini terjual (kembali ke mode Satuan/Titipan ' +
              'jika ini adalah resep terakhir).'
            }
            confirmLabel="Ya, hapus"
            busy={busy}
            onConfirm={() => handleDelete(confirmRecipeId)}
            onClose={() => {
              setConfirming(false)
              setConfirmRecipeId(null)
            }}
          />
        )}
      </td>
    </tr>
  )
}
