import { Check, Loader2, X } from 'lucide-react';
import type { AiSaveStep } from '../lib/aiSaveSteps';
import { cn } from '../lib/utils';

const SAID: Record<AiSaveStep['state'], string> = { done: 'Done: ', now: 'Now: ', later: 'Next: ', stopped: 'Stopped here: ' };

/** What AI Save is doing: done steps have a tick, the one it is on moves, later ones are quiet. A screen reader hears each new step once. */
export function AiSaveSteps({ steps }: { steps: AiSaveStep[] }) {
  const now = steps.find((step) => step.state === 'now'), stopped = steps.find((step) => step.state === 'stopped');
  return <div>
    <p role="status" className="sr-only">{now ? `${now.label}…` : ''}</p>
    <ol aria-label="AI Save steps" className="grid gap-1">
      {steps.map(({ id, label, state }) => <li key={id} className={cn('flex min-h-8 items-center gap-3 text-body transition-colors duration-200 motion-reduce:transition-none', state === 'later' && 'text-muted-foreground', state === 'now' && 'font-semibold')}>
        <span aria-hidden className={cn('grid size-6 shrink-0 place-items-center rounded-full', state === 'done' ? 'bg-success-soft text-success' : state === 'stopped' ? 'bg-destructive-soft text-destructive-text' : state === 'now' ? 'text-primary-text' : '')}>
          {state === 'done' ? <Check size={16} strokeWidth={3} className="animate-in zoom-in-50 duration-200 motion-reduce:animate-none" /> : state === 'now' ? <Loader2 size={20} className="animate-spin motion-reduce:animate-none" />
            : state === 'stopped' ? <X size={16} strokeWidth={3} /> : <span className="size-2 rounded-full bg-border" />}</span>
        <span className="min-w-0"><span className="sr-only">{SAID[state]}</span>{label}{state === 'now' && '…'}</span>
      </li>)}
    </ol>
    {stopped && <p className="mt-2 text-small text-muted-foreground">It stopped at “{stopped.label}”.</p>}
  </div>;
}
