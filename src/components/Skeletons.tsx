import { cn } from '@/lib/utils';

export function SkeletonBox({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-xl bg-[#EAE2D4] dark:bg-[#283346]', className)}
    />
  );
}

export function BillPageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading bill details">
      <div className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 space-y-3 dark:border-[#2B3648] dark:bg-[#1A2230]">
        <div className="flex items-center gap-3">
          <SkeletonBox className="h-11 w-11 rounded-xl" />
          <div className="flex-1 space-y-2">
            <SkeletonBox className="h-4 w-36" />
            <SkeletonBox className="h-3 w-24" />
          </div>
          <SkeletonBox className="h-6 w-14 rounded-full" />
        </div>
        <SkeletonBox className="h-6 w-48" />
        <SkeletonBox className="h-12 w-full" />
      </div>

      <div className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 space-y-4 dark:border-[#2B3648] dark:bg-[#1A2230]">
        <SkeletonBox className="h-36 w-full rounded-2xl" />
        <div className="flex justify-between">
          <SkeletonBox className="h-4 w-40" />
          <SkeletonBox className="h-4 w-10" />
        </div>
        <div className="grid grid-cols-4 gap-2">
          <SkeletonBox className="h-11 rounded-full" />
          <SkeletonBox className="h-11 rounded-full" />
          <SkeletonBox className="h-11 rounded-full" />
          <SkeletonBox className="h-11 rounded-full" />
        </div>
        <SkeletonBox className="h-12 w-full rounded-xl" />
      </div>

      <div className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 space-y-3 dark:border-[#2B3648] dark:bg-[#1A2230]">
        <SkeletonBox className="h-4 w-32" />
        <SkeletonBox className="h-12 w-full" />
        <SkeletonBox className="h-12 w-full" />
      </div>
    </div>
  );
}

export function CardListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading list">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 space-y-3 dark:border-[#2B3648] dark:bg-[#1A2230]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <SkeletonBox className="h-4 w-36" />
              <SkeletonBox className="h-3 w-24" />
            </div>
            <SkeletonBox className="h-6 w-16 rounded-full" />
          </div>
          <SkeletonBox className="h-16 w-full rounded-xl" />
          <div className="flex justify-between">
            <SkeletonBox className="h-3 w-28" />
            <SkeletonBox className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
