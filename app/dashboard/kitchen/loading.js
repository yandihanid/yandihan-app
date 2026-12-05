import Skeleton, { SkeletonLines } from '@/components/ui/Skeleton'

export default function KitchenLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Skeleton variant="title" />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1rem',
        }}
      >
        <Skeleton variant="card" />
        <Skeleton variant="card" />
        <Skeleton variant="card" />
      </div>
      <div className="card">
        <SkeletonLines lines={4} gap="1rem" />
      </div>
    </div>
  )
}
