import { Skeleton } from './ui/skeleton';

/** Grey shapes where the cards will be, instead of a loading picture (founder, 25 Dec 2026). */
export function FeedSkeleton({ label = 'Loading what friends are up to…' }: { label?: string }) {
  return <div role="status" className="mt-4 grid gap-4"><span className="sr-only">{label}</span>
    {[0, 1].map((n) => <div key={n} aria-hidden className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-3"><Skeleton className="size-11 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-1/4" /></div></div>
      <Skeleton className="mt-4 h-40 w-full" /></div>)}</div>;
}

/** Only the very first time the app opens on a phone: after that it opens on its last copy. */
export function PageSkeleton() {
  return <main className="ux-page"><Skeleton className="h-9 w-40" aria-hidden /><Skeleton className="mt-6 h-24 w-full" aria-hidden /><FeedSkeleton label="Opening The Unsaved…" /></main>;
}
