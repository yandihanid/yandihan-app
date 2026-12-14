import { createClient } from '@/utils/supabase/server'
import { verifySession, getMyStore } from '@/lib/dal'
import { hasInventoryFeature } from '@/lib/plan'
import InventoryLocked from '@/app/dashboard/inventory/InventoryLocked'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import { OpnameCountForm } from './form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Hitung Fisik',
}

export default async function OpnameCountPage({ params }) {
  await verifySession('/dashboard/inventory/opname')

  // Next.js 15+: `params` adalah Promise dan harus di-await.
  const { opnameId: rawOpnameId } = await params
  const opnameId = String(rawOpnameId || '')

  const store = await getMyStore()
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Hitung Fisik</h2>
        <Alert variant="info" live={false}>
          Buat toko dulu di Pengaturan sebelum melakukan stok opname.
        </Alert>
      </div>
    )
  }

  if (!hasInventoryFeature(store)) return <InventoryLocked />

  const supabase = await createClient()

  const [opnameRes, itemsRes, ingredientsRes] = await Promise.all([
    supabase
      .from('stock_opnames')
      .select('id, store_id, status, created_at, started_at, submitted_at, approved_at, notes')
      .eq('id', opnameId)
      .eq('store_id', store.id)
      .maybeSingle(),
    supabase
      .from('stock_opname_items')
      .select('id, ingredient_id, system_qty, physical_qty, waste_qty, variance_qty, reason_code, notes, created_at, updated_at')
      .eq('opname_id', opnameId)
      .order('created_at', { ascending: true }),
    supabase
      .from('ingredients')
      .select('id, name, unit')
      .eq('store_id', store.id)
      .order('name', { ascending: true }),
  ])

  if (opnameRes.error || !opnameRes.data) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Hitung Fisik</h2>
        <Alert variant="error">
          Sesi opname tidak ditemukan. {opnameRes.error?.message ?? ''}
        </Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  const opname = opnameRes.data
  const items = itemsRes.data || []
  const ingredients = ingredientsRes.data || []

  if (opname.status !== 'IN_PROGRESS') {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Hitung Fisik (Blind Count)</h2>
        <Alert variant="info">
          Sesi ini berstatus <strong>{opname.status}</strong> dan tidak bisa dihitung.
          Hanya sesi berstatus IN_PROGRESS yang bisa diisi.
        </Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <h2 className="dashboard-page-title">Hitung Fisik (Blind Count)</h2>
        <Alert variant="info">Tidak ada item opname untuk dihitung.</Alert>
        <Button href="/dashboard/inventory/opname">Kembali</Button>
      </div>
    )
  }

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <h2 className="dashboard-page-title">Hitung Fisik (Blind Count)</h2>
      <p style={{ color: 'var(--text-muted)' }}>
        Sesi <strong>{opname.status}</strong> · Masukkan stok fisik yang terhitung
        dan sisa buang (rusak/basi/tumpah) per bahan baku.
      </p>
      <OpnameCountForm
        storeId={store.id}
        opnameId={opnameId}
        opname={opname}
        items={items}
        ingredients={ingredients}
      />
    </div>
  )
}
