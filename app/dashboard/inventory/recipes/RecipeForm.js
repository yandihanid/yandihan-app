'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Field from '@/components/ui/Field'
import Input from '@/components/ui/Input'
import { addRecipe } from './actions'

export default function RecipeForm({ storeId, products = [], ingredients = [] }) {
  const router = useRouter()
  const formRef = useRef(null)
  const [open, setOpen] = useState(false)

  const [state, formAction, pending] = useActionState(
    async (_prev, formData) => addRecipe(formData),
    null
  )

  useEffect(() => {
    if (!state?.success) return
    formRef.current?.reset()
    setOpen(false)
    router.refresh()
  }, [state, router])

  if (!products.length || !ingredients.length) {
    return (
      <div className="card" style={{ padding: '1rem' }}>
        <p style={{ color: 'var(--text-muted)' }}>
          Tambahkan produk dan bahan baku terlebih dahulu sebelum mengatur resep.
        </p>
      </div>
    )
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        + Tambah Resep ke Produk
      </Button>

      <div
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.4)',
          display: open ? 'flex' : 'none',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 50,
        }}
      >
        <div
          style={{
            background: 'white',
            borderRadius: '8px',
            padding: '1.5rem',
            minWidth: '420px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
            maxHeight: '90vh',
            overflow: 'auto',
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: '1.25rem' }}>Tambah Resep</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '1rem' }}>
            Pilih produk, bahan baku, dan takaran per 1 porsi.
          </p>

          <form ref={formRef} action={formAction} className="produk-form">
            {state?.error && <Alert variant="error">{state.error}</Alert>}
            {state?.success && <Alert variant="success">Resep ditambahkan.</Alert>}

            <input type="hidden" name="storeId" value={storeId} />

            <Field id="recipe-product" label="Produk" required>
              {(props) => (
                <select {...props} name="productId" className="input">
                  <option value="">Pilih produk...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stock_mode === 'RECIPE' ? 'Resep' : 'Satuan/Titipan'})
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field id="recipe-ingredient" label="Bahan Baku" required>
              {(props) => (
                <select {...props} name="ingredientId" className="input">
                  <option value="">Pilih bahan baku...</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field id="recipe-qty" label="Takaran per 1 Porsi" required>
              {(props) => (
                <Input
                  {...props}
                  name="qtyPerPortion"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  placeholder="100"
                />
              )}
            </Field>

            <Field id="recipe-unit" label="Satuan Takaran">
              {(props) => (
                <select {...props} name="unit" defaultValue="pcs" className="input">
                  <option value="gram">gram</option>
                  <option value="ml">ml</option>
                  <option value="pcs">pcs</option>
                  <option value="ekor">ekor</option>
                </select>
              )}
            </Field>

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
              <Button type="submit" disabled={pending}>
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
