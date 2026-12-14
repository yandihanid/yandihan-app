import { verifySession, getMyStore } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import InventoryLocked from '@/app/dashboard/inventory/InventoryLocked'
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

  // Next.js 15+: `params` adalah Promise dan harus di-await.
  const { opnameId: rawOpnameId } = await params
  const opnameId = String(rawOpnameId || '')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Rekonsiliasi Opname</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melakukan stok opname.
        </Alert>
      </div>
    )
  }

  if (!hasInventoryFeature(store)) return <InventoryLocked />

  const result = await getOpnameDetail(opnameId)

  if (result.opnameError || !result.opname) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Rekonsiliasi Opname</h2>
        <Alert variant="error">{result.opnameError}</Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  if (result.opname.store_id !== store.id) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Rekonsiliasi Opname</h2>
        <Alert variant="error">Sesi opname bukan milik toko Anda.</Alert>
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
        <h2 className="dashboard-page-title">Rekonsiliasi & Approve</h2>
        <Alert variant="info">Tidak ada item opname untuk direview.</Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <h2 className="dashboard-page-title">Rekonsiliasi & Approve</h2>
      <p style={{ color: 'var(--text-muted)' }}>
        Sesi <strong>{opname.status}</strong> · Bandingkan stok sistem dengan stok
        fisik. Approve akan memperbarui stok bahan baku secara permanen.
      </p>
      <ReviewForm
        storeId={store.id}
        opnameId={opnameId}
        opname={opname}
        items={items}
        ingredients={ingredients}
      />
    </div>
  )
}
