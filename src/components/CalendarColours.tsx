import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { codeFor, EVENT_COLORS, isEventColor, tokenColor, type EventColor, type EventKind } from '../lib/eventColors';
import { saveLabel, type Labels } from '../lib/sharedCalendar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const KINDS: EventKind[] = ['host', 'guest', 'trip', 'birthday'];
const NAME_MAX = 20;

/** One colour for a whole kind, and names for my own (founder, 28 Dec 2026: "if they use pink can they set for all birthdays"). Saved at each tap. */
export function CalendarColours({ labels, onChange, onClose }: { labels: Labels; onChange: (next: Labels) => void; onClose: () => void }) {
  const [open, setOpen] = useState<EventKind | EventColor | null>(null), [name, setName] = useState(''), [error, setError] = useState('');
  const save = async (key: EventKind | EventColor, value: string | null) => {
    const before = labels, next: Labels = { colors: { ...labels.colors }, names: { ...labels.names } };
    if (isEventColor(key)) { if (value) next.names[key] = value; else delete next.names[key]; } else if (isEventColor(value)) next.colors[key] = value; else delete next.colors[key];
    setError(''); onChange(next); setOpen(null);
    try { await saveLabel(key, value); } catch { onChange(before); setError('That could not be saved. Check your connection and try again.'); }
  };
  const row = (key: EventKind | EventColor, label: string, token: string, hint?: string) => <button type="button" aria-expanded={open === key} className="flex min-h-12 w-full items-center gap-3 text-left" onClick={() => { setOpen(open === key ? null : key); if (isEventColor(key)) setName(labels.names[key] ?? ''); }}>
    <span aria-hidden className="size-6 shrink-0 rounded-full" style={{ background: tokenColor(token) }} /><span className="min-w-0 flex-1 truncate text-label">{label}{hint && <span className="font-normal text-muted-foreground"> · {hint}</span>}</span>
    <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted-foreground transition-transform ${open === key ? 'rotate-180' : ''}`} /></button>;
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm gap-3">
    <DialogHeader><DialogTitle>Colours</DialogTitle><DialogDescription>Only you see them.</DialogDescription></DialogHeader>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <section aria-label="By kind"><ul className="divide-y divide-border">{KINDS.map((kind) => { const { label, token } = codeFor(kind, null, labels), own = labels.colors[kind]; return <li key={kind}>{row(kind, label, token)}
      {open === kind && <div role="group" aria-label={`Colour for ${label}`} className="grid grid-cols-5 gap-1 pb-3">{[null, ...EVENT_COLORS].filter((c) => !c || codeFor(kind, c).token !== codeFor(kind).token).map((c) => { const plain = c ? codeFor(kind, c) : codeFor(kind), on = (own ?? null) === c; return <button key={c ?? 'usual'} type="button" aria-pressed={on} aria-label={c ? plain.label : 'The usual colour'} onClick={() => void save(kind, c)} className={`grid min-h-12 place-items-center rounded-md border-2 ${on ? 'border-primary' : 'border-transparent'}`}>
        <span className="grid size-8 place-items-center rounded-full text-card" style={{ background: tokenColor(plain.token) }}>{on && <Check size={17} strokeWidth={3} aria-hidden />}</span></button>; })}</div>}</li>; })}</ul></section>
    <section aria-labelledby="own-colours"><h3 id="own-colours" className="text-label">Your own</h3><p className="text-small text-muted-foreground">Name a colour, like Family. Then choose it from the "…" on a plan.</p>
      <ul className="divide-y divide-border">{EVENT_COLORS.map((c) => { const plain = codeFor('host', c), named = labels.names[c]; return <li key={c}>{row(c, named ?? plain.label, plain.token, named ? undefined : 'no name')}
        {open === c && <form className="flex gap-2 pb-3" onSubmit={(e) => { e.preventDefault(); void save(c, name.trim() || null); }}><input aria-label={`Name for ${plain.label}`} className="ux-field min-w-0 flex-1" maxLength={NAME_MAX} placeholder="Family" value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" className="btn-ai-soft shrink-0">Save</button></form>}</li>; })}</ul></section>
  </DialogContent></Dialog>;
}
