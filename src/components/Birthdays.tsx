import { useEffect, useId, useState } from 'react';
import { Cake, ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from 'lucide-react';
import { BIRTHDAY_REMINDERS, birthDateProblem, birthdayDay, deleteBirthday, fetchOwnBirthday, NAME_MAX, nextBirthday, NOTE_MAX, possessive, saveBirthday, saveOwnBirthday, turning, type Birthday, type BirthDate, type OwnBirthday } from '../lib/sharedCalendar';
import { shareTextOnly } from '../lib/invite';
import { TickButtons } from './TickButtons';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Switch } from './ui/switch';

const FAILED = 'That could not be saved. Check your connection and try again.';
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString('en-AU', { month: 'long' }));

type Typed = { day: string; month: string; year: string };
const typed = (b?: BirthDate | null): Typed => ({ day: b ? String(b.day) : '', month: b ? String(b.month) : '', year: b?.year ? String(b.year) : '' });
const dateOf = (t: Typed): BirthDate => ({ day: Number(t.day), month: Number(t.month), year: t.year.trim() ? Number(t.year) : null });

function DateFields({ value, onChange }: { value: Typed; onChange: (next: Typed) => void }) {
  const id = useId(), field = 'ux-field !px-2.5 mt-1.5 h-[50px] w-full min-w-0';
  return <div className="grid grid-cols-[3.75rem_minmax(0,1fr)_4.75rem] gap-2">
    <div><label className="text-label" htmlFor={`${id}d`}>Day</label><select id={`${id}d`} className={field} value={value.day} onChange={(e) => onChange({ ...value, day: e.target.value })}><option value="" />{Array.from({ length: 31 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></div>
    <div><label className="text-label" htmlFor={`${id}m`}>Month</label><select id={`${id}m`} className={field} value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })}><option value="" />{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></div>
    <div><label className="text-label" htmlFor={`${id}y`}>Year</label><input id={`${id}y`} className={field} inputMode="numeric" maxLength={4} placeholder="1996" aria-describedby={`${id}o`} value={value.year} onChange={(e) => onChange({ ...value, year: e.target.value.replace(/\D/g, '') })} /></div>
    <p id={`${id}o`} className="col-span-3 text-small text-muted-foreground">The year is optional.</p>
  </div>;
}

/** Someone new, or someone I added. */
function PersonForm({ person, on, onSaved, onDeleted }: { person?: Birthday; /** The calendar day it was started from, "2026-12-19": its day and month are filled in, never the year. */ on?: string | null; onSaved: () => void; onDeleted?: () => void }) {
  const id = useId(), [name, setName] = useState(person?.name ?? ''), [date, setDate] = useState(typed(person ?? (on ? { day: Number(on.slice(8)), month: Number(on.slice(5, 7)), year: null } : null))), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const save = async () => {
    const day = dateOf(date), problem = name.trim() ? birthDateProblem(day) : 'Add their name.';
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try { await saveBirthday({ id: person?.id, friend_id: null, name, ...day, note: person?.note ?? '', remind: person?.remind ?? ['week', 'same'] }); onSaved(); } catch { setError(FAILED); setBusy(false); }
  };
  const remove = async () => { setBusy(true); setError(''); try { await deleteBirthday(person!.id); onDeleted!(); } catch { setError('That could not be deleted. Check your connection and try again.'); setBusy(false); } };
  return <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <div><label className="text-label" htmlFor={`${id}n`}>Name</label><input id={`${id}n`} className="ux-field mt-1.5 w-full" maxLength={NAME_MAX} placeholder="Mum" value={name} onChange={(e) => setName(e.target.value)} /></div>
    <DateFields value={date} onChange={setDate} />
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <button type="submit" className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={17} className="animate-spin" aria-hidden />}{person ? 'Save' : 'Add birthday'}</button>
    {person && <button type="button" className="btn-ghost w-full text-destructive-text" disabled={busy} onClick={() => void remove()}><Trash2 size={17} aria-hidden />Delete birthday</button>}
  </form>;
}

/** One birthday (founder, 28 Dec 2026): not an event, so nobody is invited or answers. What to do about it, a reminder and a note only I see. */
export function BirthdayWindow({ person, today, onPlan, onChanged, onClose }: { person: Birthday; today: string; onPlan?: (date: string) => void; /** Something was saved. */ onChanged: () => void; onClose: () => void }) {
  const id = useId(), [editing, setEditing] = useState(false), [remind, setRemind] = useState(person.remind), [note, setNote] = useState(person.note), [busy, setBusy] = useState(false), [error, setError] = useState(''), [told, setTold] = useState('');
  const day = nextBirthday(person, today), isToday = day === today;
  const close = async (then?: () => void) => {
    if (busy) return;
    if (note.trim() !== person.note || remind.join() !== person.remind.join()) {
      setBusy(true); setError('');
      try { await saveBirthday({ ...person, remind, note }); onChanged(); } catch { setError(FAILED); setBusy(false); return; }
    }
    onClose(); then?.();
  };
  const send = async () => {
    try { if (await shareTextOnly('Happy birthday', isToday ? `Happy birthday, ${person.name}! 🎂` : `Hey ${person.name}, any plans for your birthday?`) === 'copied') setTold('Message copied. Paste it in any chat.'); }
    catch { setError('Sharing could not open. Try again.'); }
  };
  return <Dialog open onOpenChange={(o) => { if (!o) void close(); }}><DialogContent className="max-w-sm gap-3">
    <DialogHeader><DialogTitle className="pr-8 [overflow-wrap:anywhere]">{editing ? 'Change birthday' : `${possessive(person.name)} birthday`}</DialogTitle>
      <DialogDescription>{editing ? 'Only you see it.' : [isToday ? 'Today' : birthdayDay(day, true), turning(person, day)].filter(Boolean).join(' · ')}</DialogDescription></DialogHeader>
    {editing ? <><PersonForm person={person} onSaved={() => { onChanged(); onClose(); }} onDeleted={() => { onChanged(); onClose(); }} />
      <button type="button" className="btn-ghost w-full" onClick={() => setEditing(false)}><ChevronLeft size={17} aria-hidden />Back</button></> : <>
      {onPlan && <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void close(() => onPlan(day))}>Plan something</button>}
      <button type="button" className="btn-ai-soft w-full" onClick={() => void send()}>Send a message</button>
      {told && <p role="status" className="text-small">{told}</p>}
      <div><h3 className="mb-1.5 text-label">Remind me</h3><TickButtons label="When to remind me" options={BIRTHDAY_REMINDERS} chosen={remind} none="Don't remind me" disabled={busy} onChange={setRemind} /></div>
      <div><label className="text-label" htmlFor={`${id}note`}>Private note</label><textarea id={`${id}note`} rows={2} className="ux-field mt-1.5 w-full" maxLength={NOTE_MAX} placeholder="Gift ideas" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      {person.friend_id ? <p className="text-small text-muted-foreground">{person.name} shares this with friends.</p>
        : <button type="button" className="btn-ghost w-full text-info" onClick={() => setEditing(true)}>Change name or date</button>}</>}
  </DialogContent></Dialog>;
}

/** My own: friends see the day only when I say so. */
function OwnForm({ own, onSaved }: { own: OwnBirthday | null; onSaved: (next: OwnBirthday | null) => void }) {
  const [date, setDate] = useState(typed(own)), [shared, setShared] = useState(own?.shared ?? false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const save = async (next: OwnBirthday | null) => {
    const problem = next && birthDateProblem(next);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try { await saveOwnBirthday(next); onSaved(next); } catch { setError(FAILED); setBusy(false); }
  };
  return <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save({ ...dateOf(date), shared }); }}>
    <DateFields value={date} onChange={setDate} />
    <div className="flex min-h-12 items-center gap-3"><label className="min-w-0 flex-1" htmlFor="share-birthday"><span className="block text-label">Show my friends</span><span className="block text-small text-muted-foreground">It goes on their calendar. With a year, they see your age.</span></label>
      <Switch id="share-birthday" checked={shared} onCheckedChange={setShared} /></div>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <button type="submit" className="btn-primary w-full" disabled={busy}>Save</button>
    {own && <button type="button" className="btn-ghost w-full text-destructive-text" disabled={busy} onClick={() => void save(null)}><Trash2 size={17} aria-hidden />Delete my birthday</button>}
  </form>;
}

/** Everyone's, soonest first, and mine. */
export function BirthdaysWindow({ people, today, on, adding, onOpen, onChanged, onClose }: { people: Birthday[]; today: string; /** The day chosen on the calendar. */ on?: string | null; /** Straight to a new one. */ adding?: boolean; onOpen: (person: Birthday) => void; onChanged: () => void; onClose: () => void }) {
  const [step, setStep] = useState<'list' | 'add' | 'own'>(adding ? 'add' : 'list'), [own, setOwn] = useState<OwnBirthday | null>(), [failed, setFailed] = useState(false);
  useEffect(() => { let live = true; fetchOwnBirthday().then((b) => { if (live) setOwn(b); }, () => { if (live) setFailed(true); }); return () => { live = false; }; }, []);
  const row = 'flex min-h-14 w-full items-center gap-3 border-b border-border text-left last:border-0';
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm gap-3">
    <DialogHeader><DialogTitle>{step === 'add' ? 'Add a birthday' : step === 'own' ? 'My birthday' : 'Birthdays'}</DialogTitle><DialogDescription>{step === 'own' ? 'Only friends you accepted can see it, and only if you switch it on.' : 'They come back every year. Only you see the ones you add.'}</DialogDescription></DialogHeader>
    {step === 'add' ? <PersonForm on={on} onSaved={() => { onChanged(); if (adding) onClose(); else setStep('list'); }} /> : step === 'own' ? <OwnForm own={own ?? null} onSaved={(next) => { setOwn(next); setStep('list'); }} /> : <>
      {people.length > 0 && <ul className="-mx-1 max-h-[40dvh] overflow-y-auto overscroll-contain px-1">{people.map((p) => { const day = nextBirthday(p, today); return <li key={p.id}><button type="button" className={row} onClick={() => onOpen(p)}><Cake size={20} className="shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 py-2"><span className="block text-label [overflow-wrap:anywhere]">{p.name}</span><span className="block text-small text-muted-foreground">{[day === today ? 'Today' : birthdayDay(day), turning(p, day)].filter(Boolean).join(' · ')}</span></span><ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden /></button></li>; })}</ul>}
      <button type="button" className="btn-primary w-full" onClick={() => setStep('add')}><Plus size={17} aria-hidden />Add a birthday</button>
      {!failed && own !== undefined && <button type="button" className={`${row} border-0`} onClick={() => setStep('own')}><Cake size={20} className="shrink-0 text-muted-foreground" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-label">My birthday</span><span className="block text-small text-muted-foreground">{own ? own.shared ? 'Your friends can see it' : 'Only you can see it' : 'Add it so friends remember'}</span></span><ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden /></button>}</>}
    {step !== 'list' && !adding && <button type="button" className="btn-ghost w-full" onClick={() => setStep('list')}><ChevronLeft size={17} aria-hidden />Back</button>}
  </DialogContent></Dialog>;
}
