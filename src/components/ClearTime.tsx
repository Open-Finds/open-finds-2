import { X } from 'lucide-react';

/** The X inside a time field, when it has a time (founder, 30 Dec 2026: beside the time, not a line of words). An X and never a bin: a bin takes the whole place away. Its field needs `pr-12`, and a `relative` box round both that ends where the field does. */
export function ClearTime({ label = 'Clear the time', onClick }: { label?: string; onClick: () => void }) {
  return <button type="button" aria-label={label} onClick={onClick} className="absolute bottom-2 right-1 grid size-9 place-items-center rounded-full after:absolute after:-inset-1 after:content-[''] bg-card text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:bg-background"><X size={18} aria-hidden /></button>;
}
