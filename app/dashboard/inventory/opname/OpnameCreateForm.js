'use client'

import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import { createOpnameSession } from './actions'

// Form pembuatan sesi opname. Dipisah jadi client component supaya pesan
// error dari server action benar-benar terlihat (form action di Server
// Component akan membuang nilai { error } yang dikembalikan action).
export default function OpnameCreateForm({ storeId }) {
  const router = useRouter()
  const formRef = useRef(null)

  const [state, formAction, pending] = useActionState(
    async (_prev, formData) => createOpnameSession(formData),
    null
  )

  useEffect(() => {
    if (!state?.success) return
    formRef.current?.reset()
    router.refresh()
  }, [state, router])

  return (
    <form
      ref={formRef}
      action={formAction}
      style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}
    >
      <input type="hidden" name="storeId" value={storeId} />

      {state?.error && <Alert variant="error">{state.error}</Alert>}
      {state?.success && <Alert variant="success">Sesi opname dibuat.</Alert>}

      <div
        className="form-group"
        style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: '240px' }}
      >
        <label className="label" htmlFor="opname-notes">
          Catatan (opsional)
        </label>
        <input
          id="opname-notes"
          name="notes"
          placeholder="Misal: Opname akhir bulan"
          className="input"
        />
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? 'Membuat…' : 'Buat Sesi'}
      </Button>
    </form>
  )
}
