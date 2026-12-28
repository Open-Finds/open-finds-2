import type { AiSaveStep } from '../lib/aiSaveSteps';
import { AiSaveSteps } from './AiSaveSteps';
import { Button } from './ui/button';

/** AI Save while it works: what it is doing, with the buttons already in place, grey until the venue is found (founder, 22 and 28 Dec 2026). */
export function AiSaveWaiting({ note, steps }: { note: string; steps: AiSaveStep[] }) {
  return <div className="grid gap-3">
    <div className="rounded-lg border border-border p-3"><AiSaveSteps steps={steps} /></div>
    <div className="grid grid-cols-2 gap-2 [&>button]:px-2">
      <Button variant="secondary" disabled>Save Venue</Button>
      <Button variant="secondary" disabled>Quick Share</Button>
      <Button variant="secondary" disabled className="col-span-2">Create Plan</Button>
    </div>
    <p className="text-center text-small text-muted-foreground">{note}</p>
  </div>;
}
