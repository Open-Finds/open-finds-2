/** How far a few photos are, being made ready or on their way (founder, 30 Dec 2026). It only ever counts what has really arrived. */
export function UploadBar({ done, all, words }: { done: number; all: number; words?: string }) {
  if (all < 2 && !words) return null;
  return <div className="mb-3 w-full">
    {all > 1 && <div role="progressbar" aria-label="Photos" aria-valuemin={0} aria-valuemax={all} aria-valuenow={done} className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.max(4, 100 * done / all)}%` }} /></div>}
    {words && <p className="mt-2 text-center text-small text-muted-foreground">{words}</p>}
  </div>;
}
