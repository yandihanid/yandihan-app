'use client'

import { useActionState, useEffect, useRef } from 'react'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Field from '@/components/ui/Field'
import Input from '@/components/ui/Input'
import { updatePassword } from './actions'

/**
 * Form password akun pemilik. Email hanya ditampilkan (tidak bisa diubah dari
 * sini) karena perubahan email membutuhkan alur verifikasi tersendiri.
 */
export default function AccountSettingsForm({ email }) {
  const [state, formAction, pending] = useActionState(
    async (_prev, formData) => updatePassword(formData),
    null
  )
  const formRef = useRef(null)

  useEffect(() => {
    if (state?.success) formRef.current?.reset()
  }, [state])

  return (
    <form ref={formRef} action={formAction} className="settings-form">
      {state?.error && <Alert variant="error">{state.error}</Alert>}
      {state?.success && <Alert variant="success">Password berhasil diperbarui.</Alert>}

      <div className="form-group">
        <span className="label">Email Login</span>
        <p style={{ margin: 0 }}>{email || '-'}</p>
        <span className="field-hint">
          Email dipakai untuk masuk ke dashboard. Hubungi dukungan jika ingin mengganti email.
        </span>
      </div>

      <div className="settings-form-row">
        <Field id="account-password" label="Password Baru" required hint="Minimal 8 karakter.">
          {(props) => (
            <Input
              {...props}
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={72}
              placeholder="Masukkan password baru"
            />
          )}
        </Field>

        <Field id="account-password-confirm" label="Ulangi Password Baru" required>
          {(props) => (
            <Input
              {...props}
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={72}
              placeholder="Ulangi password baru"
            />
          )}
        </Field>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? 'Menyimpan…' : 'Ganti Password'}
      </Button>
    </form>
  )
}
