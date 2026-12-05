export function SkeletonBlock({className = ''}: {className?: string}) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-[var(--border)] ${className}`}
    />
  );
}

export function SkeletonCard({className = ''}: {className?: string}) {
  return (
    <div
      aria-hidden="true"
      className={`bizora-card p-5 ${className}`}
    >
      <div className="space-y-3">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-2/3" />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SkeletonBlock className="h-40 w-full rounded-2xl" />
        <SkeletonBlock className="h-40 w-full rounded-2xl" />
        <SkeletonBlock className="h-40 w-full rounded-2xl" />
        <SkeletonBlock className="h-40 w-full rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SkeletonBlock className="h-80 w-full rounded-2xl lg:col-span-2" />
        <SkeletonBlock className="h-80 w-full rounded-2xl" />
      </div>
      <SkeletonBlock className="h-64 w-full rounded-2xl" />
    </div>
  );
}
