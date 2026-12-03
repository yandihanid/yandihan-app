'use client'

import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Field from '@/components/ui/Field'
import Input from '@/components/ui/Input'
import { useToast } from '@/components/ui/Toast'
import { restoreTransactionStock } from './actions'

// Form retur stok. Client component supaya pesan error/sukses dari server
// action benar-benar tampil (form action di Server Component membuang hasilnya).
export default function RefundForm({ storeId }) {
  const router = useRouter()
  const toast = useToast()
  const formRef = useRef(null)

  const [state, formAction, pending] = useActionState(
    async (_prev, formData) => restoreTransactionStock(formData),
    null
  )

  useEffect(() => {
    if (state?.error) {
      toast.error(state.error)
      return
    }
    if (state?.success) {
      formRef.current?.reset()
      toast.success('Stok transaksi berhasil dikembalikan.')
      router.refresh()
    }
  }, [state, toast, router])

  return (
    <form
      ref={formRef}
      action={formAction}
      style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}
    >
      <input type="hidden" name="storeId" value={storeId} />

      {state?.error && <Alert variant="error">{state.error}</Alert>}

      <Field id="ledger-tx-id" label="ID Transaksi" required>
        {(props) => (
          <Input {...props} name="transactionId" placeholder="Tempel ID transaksi" />
        )}
      </Field>

      <Field id="ledger-reason" label="Alasan Retur">
        {(props) => (
          <Input {...props} name="reason" placeholder="Misal: Pelanggan batalkan" />
        )}
      </Field>

      <Field id="ledger-notes" label="Catatan (opsional)">
        {(props) => (
          <Input {...props} name="notes" placeholder="Catatan tambahan…" />
        )}
      </Field>

      <Button type="submit" disabled={pending}>
        {pending ? 'Memproses…' : 'Proses Retur Stok'}
      </Button>
    </form>
  )
}
