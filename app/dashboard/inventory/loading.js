import Skeleton, { SkeletonLines } from '@/components/ui/Skeleton'

/**
 * Skeleton untuk seluruh sub-tab Inventory (bahan baku, resep, ledger,
 * opname). Navigasi dari menu jadi langsung menampilkan kerangka halaman
 * alih-alih layar kosong selama query Supabase berjalan.
 */
export default function InventoryLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Skeleton variant="title" />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        <Skeleton variant="card" />
        <Skeleton variant="card" />
      </div>
      <div className="card">
        <SkeletonLines lines={4} gap="1rem" />
      </div>
      <div className="card">
        <SkeletonLines lines={6} gap="1rem" />
      </div>
    </div>
  )
}
