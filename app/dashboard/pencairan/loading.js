import Skeleton, { SkeletonLines } from '@/components/ui/Skeleton'

export default function PencairanLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Skeleton variant="title" />
      <div className="card">
        <SkeletonLines lines={8} gap="1rem" />
      </div>
    </div>
  )
}
