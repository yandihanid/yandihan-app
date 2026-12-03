import { verifySession, getMyStore } from '@/lib/dal'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import { ReviewForm } from './form'
import { getOpnameDetail } from '../../actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Review & Approve',
}

export default async function OpnameReviewPage({ params }) {
  await verifySession('/dashboard/inventory/opname')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Rekonsiliasi Opname</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melakukan stok opname.
        </Alert>
      </div>
    )
  }

  const opnameId = String(params?.opnameId || '')
  const result = await getOpnameDetail(opnameId)

  if (result.opnameError || !result.opname) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2>Rekonsiliasi Opname</h2>
        <Alert variant="error">{result.opnameError}</Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  const opname = result.opname
  const items = result.items || []
  const ingredients = result.ingredients || []

  if (items.length === 0) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 style={{ fontSize: '1.5rem', fontWeight: '600' }}>Rekonsiliasi & Approve</h2>
        <Alert variant="info">Tidak ada item opname untuk direview.</Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <h2 style={{ fontSize: '1.5rem', fontWeight: '600' }}>Rekonsiliasi & Approve</h2>
      <p style={{ color: 'var(--text-muted)' }}>
        Sesi <strong>{opname.status}</strong> · Bandingkan stok sistem dengan stok
        fisik. Approve akan memperbarui stok bahan baku secara permanen.
      </p>
      <ReviewForm
        opnameId={opnameId}
        opname={opname}
        items={items}
        ingredients={ingredients}
      />
    </div>
  )
}
