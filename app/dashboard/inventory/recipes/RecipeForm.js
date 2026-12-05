'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Field from '@/components/ui/Field'
import Input from '@/components/ui/Input'
import { useToast } from '@/components/ui/Toast'
import { addRecipe } from './actions'

export default function RecipeForm({
  storeId,
  products = [],
  ingredients = [],
  existingRecipes = [],
}) {
  const router = useRouter()
  const toast = useToast()
  const formRef = useRef(null)
  const nextKeyRef = useRef(2)
  const [open, setOpen] = useState(false)
  const [productId, setProductId] = useState('')
  const [rows, setRows] = useState(() => [{ key: 1, ingredientId: '', qty: '1' }])
  const [error, setError] = useState(null)
  const [pending, startTransition] = useTransition()

  const makeEmptyRow = () => ({
    key: nextKeyRef.current++,
    ingredientId: '',
    qty: '1',
  })

  const resetForm = () => {
    formRef.current?.reset()
    setProductId('')
    setError(null)
    setRows([makeEmptyRow()])
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (pending || !productId || payload.length === 0) return

    // Bangun FormData dari elemen form lalu timpa `items` dengan state terkini.
    // Ini memastikan semua baris bahan baku ikut terkirim, bukan hanya satu.
    const formData = new FormData(event.currentTarget)
    formData.set('storeId', storeId)
    formData.set('productId', productId)
    formData.set('items', JSON.stringify(payload))

    setError(null)
    startTransition(async () => {
      const res = await addRecipe(formData)
      if (res?.error) {
        setError(res.error)
        return
      }
      toast.success(`${res?.count ?? payload.length} bahan resep disimpan.`)
      setOpen(false)
      resetForm()
      router.refresh()
    })
  }

  if (!products.length || !ingredients.length) {
    return (
      <div className="card" style={{ padding: '1rem' }}>
        <p style={{ color: 'var(--text-muted)' }}>
          Tambahkan produk dan bahan baku terlebih dahulu sebelum mengatur resep.
        </p>
      </div>
    )
  }

  const ingredientById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]))
  const existingIds = new Set(
    existingRecipes
      .filter((recipe) => recipe.product_id === productId)
      .map((recipe) => recipe.ingredient_id)
  )

  // Hanya baris yang sudah memilih bahan yang dikirim. Baris kosong diabaikan,
  // tetapi baris yang sudah memilih bahan tetap divalidasi takarannya di server.
  const payload = rows
    .filter((row) => row.ingredientId)
    .map((row) => ({ ingredientId: row.ingredientId, qty: row.qty }))

  const updateRow = (key, patch) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row))
    )
  }

  const handleOpen = () => {
    setOpen(true)
    setProductId('')
    setRows([{ key: nextKeyRef.current++, ingredientId: '', qty: '1' }])
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={handleOpen}>
        + Tambah Resep ke Produk
      </Button>

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-modal-title"
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.4)',
          display: open ? 'flex' : 'none',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 50,
          padding: '1rem',
        }}
      >
        <div
          style={{
            background: 'white',
            borderRadius: '8px',
            padding: '1.5rem',
            width: 'min(680px, 96vw)',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
            maxHeight: '90vh',
            overflow: 'auto',
          }}
        >
          <h2 id="recipe-modal-title" style={{ marginTop: 0, fontSize: '1.25rem' }}>
            Tambah Resep
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '1rem' }}>
            Pilih produk, lalu tambahkan satu atau beberapa bahan baku sekaligus.
            Satuan takaran mengikuti satuan bahan baku.
          </p>

          <form ref={formRef} onSubmit={handleSubmit} className="produk-form">
            {error && <Alert variant="error">{error}</Alert>}

            <input type="hidden" name="storeId" value={storeId} />
            <input type="hidden" name="items" value={JSON.stringify(payload)} />

            <Field id="recipe-product" label="Produk" required>
              {(props) => (
                <select
                  {...props}
                  name="productId"
                  className="input"
                  value={productId}
                  onChange={(event) => {
                    setProductId(event.target.value)
                    setRows([{ key: nextKeyRef.current++, ingredientId: '', qty: '1' }])
                  }}
                >
                  <option value="">Pilih produk...</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} ({product.stock_mode === 'RECIPE' ? 'Resep' : 'Satuan/Titipan'})
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <div style={{ marginTop: '0.75rem', overflowX: 'auto' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(170px, 1fr) 110px 80px 44px',
                  gap: '0.5rem',
                  alignItems: 'end',
                  minWidth: '430px',
                }}
              >
                {rows.map((row, index) => {
                  const selectedElsewhere = new Set(
                    rows
                      .filter((other) => other.key !== row.key && other.ingredientId)
                      .map((other) => other.ingredientId)
                  )
                  const unit = ingredientById.get(row.ingredientId)?.unit || ''

                  return (
                    <div key={row.key} style={{ display: 'contents' }}>
                      <div>
                        <label className="label" htmlFor={`recipe-ingredient-${row.key}`}>
                          Bahan Baku {index + 1}
                        </label>
                        <select
                          id={`recipe-ingredient-${row.key}`}
                          className="input"
                          value={row.ingredientId}
                          onChange={(event) =>
                            updateRow(row.key, { ingredientId: event.target.value })
                          }
                        >
                          <option value="">Pilih bahan...</option>
                          {ingredients.map((ingredient) => {
                            const alreadyInRecipe = existingIds.has(ingredient.id)
                            const chosenInOtherRow = selectedElsewhere.has(ingredient.id)
                            return (
                              <option
                                key={ingredient.id}
                                value={ingredient.id}
                                disabled={alreadyInRecipe || chosenInOtherRow}
                              >
                                {ingredient.name} ({ingredient.unit})
                                {alreadyInRecipe ? ' — sudah ada' : ''}
                              </option>
                            )
                          })}
                        </select>
                      </div>

                      <div>
                        <label className="label" htmlFor={`recipe-qty-${row.key}`}>
                          Takaran
                        </label>
                        <Input
                          id={`recipe-qty-${row.key}`}
                          type="number"
                          min="0.001"
                          step="0.001"
                          inputMode="decimal"
                          placeholder="100"
                          value={row.qty}
                          required={Boolean(row.ingredientId)}
                          onChange={(event) => updateRow(row.key, { qty: event.target.value })}
                        />
                      </div>

                      <div>
                        <span className="label">Satuan</span>
                        <div
                          className="input"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            background: 'var(--bg-subtle, #f3f4f6)',
                            color: unit ? 'inherit' : 'var(--text-muted)',
                          }}
                        >
                          {unit || '—'}
                        </div>
                      </div>

                      <div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setRows((current) =>
                              current.length <= 1
                                ? current
                                : current.filter((item) => item.key !== row.key)
                            )
                          }
                          disabled={rows.length <= 1}
                          aria-label={`Hapus bahan ${index + 1}`}
                          title="Hapus bahan"
                          style={{ padding: '0.45rem 0.5rem' }}
                        >
                          ×
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div style={{ marginTop: '0.5rem' }}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setRows((current) => [...current, makeEmptyRow()])}
                >
                  + Tambah Bahan
                </Button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
              <Button
                type="submit"
                disabled={pending || !productId || payload.length === 0}
              >
                {pending ? 'Menyimpan…' : 'Simpan Resep'}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Batal
              </Button>
            </div>
          </form>
        </div>
      </div>
    </>
  )
}
