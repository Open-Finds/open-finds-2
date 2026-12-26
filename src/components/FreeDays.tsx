import { useEffect, useId, useState } from 'react';
import { ArrowRight, Check, Hand, Loader2, Plus, Trash2 } from 'lucide-react';
import { FREE_NOTE_MAX, saveFreeDay, type FreeDay, type FreePart } from '../lib/supabase';
import { dayFromToday, FREE_PARTS, freeDayLabel, freePeople, freeWhen } from '../lib/freeDays';
import { nameList } from '../lib/friendActivity';
import { PersonInitial } from './PersonInitial';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const first = (name: string) => name.trim().split(/\s+/)[0] || 'A friend';
const ring = 'grid size-16 place-items-center rounded-full';

/** The circles at the top of Discover: who is free soon, and me. Like stories, but each one is a day to meet. */
export function FreeTray({ days, onAdd, onOpen }: { days: FreeDay[]; onAdd: () => void; onOpen: (userId: string) => void }) {
  const people = freePeople(days);
  return <section aria-label="Who is free" className="mt-2">
    <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 pt-2 [scrollbar-width:none]">
      <li className="shrink-0"><button type="button" className="grid w-[4.5rem] justify-items-center gap-1 text-center" onClick={onAdd}>
        <span className={`${ring} border-2 border-dashed border-primary bg-card ring-2 ring-inset ring-primary text-primary-text`}><Plus size={26} aria-hidden /></span>
        <span className="text-xs font-semibold leading-tight">I'm free</span></button></li>
      {people.map(([soonest]) => <li key={soonest.user_id} className="shrink-0">
        <button type="button" className="grid w-[4.5rem] justify-items-center gap-1 text-center" onClick={() => onOpen(soonest.user_id)}
          aria-label={soonest.is_own ? `You're free ${freeWhen(soonest)}` : `${soonest.display_name} is free ${freeWhen(soonest)}`}>
          <span className={`${ring} relative bg-primary-gradient p-[3px]`}><span className="grid size-full place-items-center rounded-full border-2 border-background bg-ai-soft text-heading font-extrabold text-ai-soft-foreground">{first(soonest.is_own ? 'You' : soonest.display_name).charAt(0).toUpperCase()}</span>
            {soonest.is_own && soonest.keen_count > 0 && <span className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-ai text-xs font-bold text-ai-foreground">{soonest.keen_count}</span>}
            {soonest.is_keen && <span className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-success text-background"><Check size={14} aria-hidden /></span>}</span>
          <span className="w-full leading-tight"><span className="block truncate text-xs font-semibold">{soonest.is_own ? 'You' : first(soonest.display_name)}</span><span className="block truncate text-xs text-muted-foreground">{freeDayLabel(soonest.day)}</span></span>
        </button></li>)}
      {!people.length && <li className="grid min-w-0 flex-1 content-center pb-4 text-small text-muted-foreground">Free this week? Let your friends know and see who's keen.</li>}
    </ul>
  </section>;
}

/** What it says and what can be done about it: the same on the feed and in the window. */
function FreeWords({ item, onKeen, onPlan, onRemove }: { item: FreeDay; onKeen: () => void; onPlan: () => void; onRemove: () => void }) {
  const others = item.keen_count - (item.is_keen ? 1 : 0);
  const about = item.is_own ? freeDayLabel(item.day) : `${first(item.display_name)}, ${freeDayLabel(item.day)}`;
  return <>
    <p className="mt-3 rounded-lg bg-primary-soft p-4 text-foreground"><span className="look-heading block text-subheading">Free {freeWhen(item)}</span><span className="[overflow-wrap:anywhere]">{item.note || 'Want to catch up?'}</span></p>
    {item.is_own ? <p className="mt-2 text-small text-muted-foreground">{item.keen.length ? <><strong className="text-foreground">{nameList(item.keen)}</strong> {item.keen.length === 1 ? 'is' : 'are'} keen</> : "Nobody has answered yet. You'll get a note under the bell."}</p>
      : (item.is_keen || others > 0) && <p className="mt-2 text-small text-muted-foreground">{item.is_keen ? `${first(item.display_name)} knows you're keen.` : ''}{others > 0 ? ` ${others} ${others === 1 ? 'other friend is' : 'other friends are'} keen.` : ''}</p>}
    <div className="mt-3 grid grid-cols-2 gap-2">
      {item.is_own
        ? <button type="button" className="btn-outline btn-sm" aria-label={`Not free any more, ${about}`} onClick={onRemove}><Trash2 size={16} aria-hidden />Not free</button>
        : <button type="button" className={`${item.is_keen ? 'btn-outline text-success' : 'btn-ai-soft'} btn-sm`} aria-pressed={item.is_keen} aria-label={`I'm keen: ${about}`} onClick={onKeen}>{item.is_keen ? <Check size={16} aria-hidden /> : <Hand size={16} aria-hidden />}{item.is_keen ? "You're keen" : "I'm keen"}</button>}
      <button type="button" aria-label={`Make a plan: ${about}`} onClick={onPlan}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-accent-highlight bg-card text-small font-extrabold text-accent-highlight">Make a plan <ArrowRight size={16} aria-hidden /></button>
    </div>
  </>;
}
type Does = { onKeen: (item: FreeDay) => void; onPlan: (day: string) => void; onRemove: (item: FreeDay) => void };

/** A free day on the feed. */
export function FreeCard({ item, posted, onKeen, onPlan, onRemove }: { item: FreeDay; posted: string } & Does) {
  return <>
    <div className="flex items-center gap-3"><PersonInitial name={item.is_own ? 'You' : item.display_name} />
      <div className="min-w-0"><p><strong>{item.is_own ? 'You' : item.display_name}</strong> {item.is_own ? 'are' : 'is'} free to catch up</p><p className="text-sm text-muted-foreground">{posted}</p></div></div>
    <FreeWords item={item} onKeen={() => onKeen(item)} onPlan={() => onPlan(item.day)} onRemove={() => onRemove(item)} />
  </>;
}

/** Every day one person is free, opened from their circle. */
export function FreePersonDialog({ days, problem, onClose, onAdd, onKeen, onPlan, onRemove }: { days: FreeDay[]; problem: string; onClose: () => void; onAdd: () => void } & Does) {
  const own = days[0]?.is_own;
  // The last one was taken back: nothing left to show.
  useEffect(() => { if (!days.length) onClose(); }, [days.length, onClose]);
  if (!days.length) return null;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent>
    <DialogHeader><DialogTitle>{own ? "When you're free" : `${first(days[0].display_name)} is free`}</DialogTitle>
      <DialogDescription>{own ? 'All your friends can see this.' : `Tell ${first(days[0].display_name)} you're keen, or start the plan yourself.`}</DialogDescription></DialogHeader>
    <ul className="divide-y divide-border">{days.map((d) => <li key={d.id} className="pb-4"><FreeWords item={d} onKeen={() => onKeen(d)} onPlan={() => onPlan(d.day)} onRemove={() => onRemove(d)} /></li>)}</ul>
    {problem && <p role="alert" className="text-small text-destructive-text">{problem}</p>}
    {own && <button type="button" className="btn-ghost w-full text-info" onClick={onAdd}><Plus size={17} aria-hidden />Add another day</button>}
  </DialogContent></Dialog>;
}

const WEEK = 7;
/** "Hey, I'm free this day! Want to catch up?" */
export function FreeDayDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const id = useId();
  const [day, setDay] = useState('');
  const [part, setPart] = useState<FreePart>('any');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const week = Array.from({ length: WEEK }, (_, i) => dayFromToday(i));
  const save = async () => {
    if (busy) return;
    if (!day) { setError('Pick a day first.'); return; }
    if (day < week[0] || day > dayFromToday(60)) { setError('Pick a day in the next two months.'); return; }
    setBusy(true); setError('');
    try { await saveFreeDay(day, part, note); } catch { setError('That could not be shared. Check your connection and try again.'); setBusy(false); return; }
    onSaved();
  };
  const chip = (on: boolean) => `min-h-11 rounded-full border px-4 text-small font-semibold ${on ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text' : 'border-border bg-card'}`;
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}><DialogContent>
    <DialogHeader><DialogTitle>When are you free?</DialogTitle><DialogDescription>All your friends see it, and can say they're keen.</DialogDescription></DialogHeader>
    <div role="group" aria-label="Day" className="flex flex-wrap gap-2">{week.map((d) => <button key={d} type="button" aria-pressed={day === d} className={chip(day === d)} onClick={() => { setDay(d); setError(''); }}>{freeDayLabel(d)}</button>)}</div>
    <div><label className="text-label" htmlFor={`${id}-day`}>Or another day</label>
      <input id={`${id}-day`} type="date" className="ux-field mt-2 w-full min-w-0" min={week[0]} max={dayFromToday(60)} value={day} aria-invalid={!!error} onChange={(e) => { setDay(e.target.value); setError(''); }} /></div>
    <div role="group" aria-label="Time of day" className="flex flex-wrap gap-2">{FREE_PARTS.map(({ value, label }) => <button key={value} type="button" aria-pressed={part === value} className={chip(part === value)} onClick={() => setPart(value)}>{label}</button>)}</div>
    <div><label className="text-label" htmlFor={`${id}-note`}>Say something <span className="text-small font-normal text-muted-foreground">· optional</span></label>
      <input id={`${id}-note`} className="ux-field mt-2 w-full" maxLength={FREE_NOTE_MAX} value={note} placeholder="Want to catch up?" onChange={(e) => setNote(e.target.value)} /></div>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void save()}>{busy && <Loader2 size={17} className="animate-spin" aria-hidden />}Tell my friends</button>
  </DialogContent></Dialog>;
}
