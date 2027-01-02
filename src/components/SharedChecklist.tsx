import { Check } from 'lucide-react';
import type { SharedChecklistItem } from '../lib/eventChecklist';

/**
 * The checklist guests see on an event (tracker 41, founder OK 20 Dec): only the items the host shares, read-only, for
 * anyone who can open the event, with or without the app or the checklist setting. Items someone has got show who, and
 * notes people chose to share. Ticking and notes are in Michael's app.
 */
export function SharedChecklist({ items }: { items: SharedChecklistItem[] }) {
  const tasks = items.filter(item => item.kind !== 'heading');
  if (!tasks.length) return null;
  const done = tasks.filter(item => item.done).length;
  return <section className="mt-4 grid gap-3 rounded-lg border border-border bg-card p-5" aria-labelledby="shared-checklist-heading">
    <h2 id="shared-checklist-heading" className="flex items-baseline justify-between gap-3 text-subheading text-foreground">
      Checklist <span className="text-small font-normal tabular-nums text-muted-foreground">{done} of {tasks.length} done</span>
    </h2>
    <ul className="grid min-w-0 gap-1">
      {items.map(item => item.kind === 'heading'
        ? <li key={item.id} className="break-words pt-2 text-label text-muted-foreground">{item.text}</li>
        : <SharedRow key={item.id} item={item} />)}
    </ul>
  </section>;
}

function SharedRow({ item }: { item: SharedChecklistItem }) {
  const got = item.takers.filter(taker => taker.contributed);
  const notes = item.takers.filter(taker => taker.note);
  return <li className="flex min-w-0 items-start gap-2 py-1">
    <span aria-hidden="true" className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm border ${item.done ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>
      {item.done && <Check size={12} strokeWidth={3} />}
    </span>
    <div className="min-w-0 flex-1">
      <p className={`break-words text-body ${item.done ? 'text-muted-foreground line-through' : ''}`}>{item.text}{item.done && <span className="sr-only">, done</span>}</p>
      {got.length > 0 && <p className="break-words text-small text-muted-foreground">Got it: {got.map(taker => taker.mine ? 'you' : taker.name).join(', ')}</p>}
      {notes.map((taker, i) => <p key={i} className="break-words text-small text-muted-foreground">{taker.mine ? 'You' : taker.name}: {taker.note}</p>)}
    </div>
  </li>;
}
