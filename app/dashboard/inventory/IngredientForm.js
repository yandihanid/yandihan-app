'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Field from '@/components/ui/Field'
import Input from '@/components/ui/Input'
import { addIngredient } from './actions'

export default function IngredientForm({ storeId }) {
  const router = useRouter()
  const formRef = useRef(null)

  const [state, formAction, pending] = useActionState(
    async (_prev, formData) => addIngredient(formData),
    null
  )

  useEffect(() => {
    if (!state?.success) return
    formRef.current?.reset()
    router.refresh()
  }, [state, router])

  return (
    <form ref={formRef} action={formAction} className="produk-form">
      {state?.error && <Alert variant="error">{state.error}</Alert>}
      {state?.success && <Alert variant="success">Bahan baku ditambahkan.</Alert>}

      <input type="hidden" name="storeId" value={storeId} />

      <div className="produk-form-row">
        <Field id="ingredient-name" label="Nama Bahan Baku" required>
          {(props) => (
            <Input {...props} name="name" maxLength={120} placeholder="Misal: Daging Ayam" />
          )}
        </Field>

        <Field id="ingredient-unit" label="Satuan">
          {(props) => (
            <select {...props} name="unit" defaultValue="pcs" className="input">
              <option value="gram">gram</option>
              <option value="ml">ml</option>
              <option value="pcs">pcs</option>
              <option value="ekor">ekor</option>
            </select>
          )}
        </Field>

        <Field id="ingredient-current-qty" label="Stok Saat Ini" required>
          {(props) => (
            <Input
              {...props}
              name="currentQty"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              placeholder="0"
            />
          )}
        </Field>

        <Field id="ingredient-min-qty" label="Stok Minimum (Peringatan)" required>
          {(props) => (
            <Input
              {...props}
              name="minQty"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              placeholder="0"
            />
          )}
        </Field>

        <Button type="submit" disabled={pending}>
          {pending ? 'Menyimpan…' : 'Tambah Bahan Baku'}
        </Button>
      </div>
    </form>
  )
}
