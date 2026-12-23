import { Search } from 'lucide-react';
import { Button } from './ui/button';

/** AI Save while it works: the venue card and buttons are already in place, grey until the venue is found (founder, 22 Dec 2026). */
export function AiSaveWaiting({ note }: { note: string }) {
  return <div className="grid gap-3">
    <div className="flex items-center gap-3 rounded-lg border border-border p-3 text-muted-foreground">
      <span className="flex size-14 shrink-0 items-center justify-center rounded-md bg-muted"><Search size={22} aria-hidden="true" /></span>
      <span className="font-semibold">Looking…</span>
    </div>
    <div className="grid grid-cols-2 gap-2 [&>button]:px-2 [&>button]:text-sm">
      <Button variant="secondary" disabled>Save Venue</Button>
      <Button variant="secondary" disabled>Quick Share</Button>
      <Button variant="secondary" disabled className="col-span-2">Create Plan</Button>
    </div>
    <p className="text-center text-small text-muted-foreground">{note}</p>
  </div>;
}
