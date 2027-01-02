import { useState } from 'react';
import { Trash2, Users } from 'lucide-react';
import type { Coord } from '../../lib/geolocation';
import type { MeetFirst } from '../../lib/planner';
import { formatTime } from '../../lib/time';
import { AddressInput } from '../AddressInput';
import { ClearTime } from '../ClearTime';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';

/** The place to meet before the first stop, at the top of the plan's first day (founder, 30 Dec 2026). Nothing about it has to be filled in. */
export function MeetRow({ meet, onOpen }: { meet?: MeetFirst; onOpen: () => void }) {
  if (!meet) return <button type="button" className="flex min-h-11 w-full items-center gap-2 text-left text-label text-info" onClick={onOpen}><Users size={18} aria-hidden />Meet somewhere first?</button>;
  return <button type="button" className="flex min-h-[68px] w-full items-center gap-3 border-b border-border py-2 text-left" onClick={onOpen}>
    <span className="grid size-12 shrink-0 place-items-center rounded-md bg-ai-soft text-ai" aria-hidden><Users size={20} /></span>
    <span className="min-w-0 flex-1"><span className="line-clamp-2 text-label [overflow-wrap:anywhere]">{meet.place}</span>
      <span className="block text-small text-muted-foreground"><span className="font-semibold tabular-nums text-info">{meet.time ? formatTime(meet.time) : 'Add time'}</span> · Meet first</span></span>
  </button>;
}

export function MeetWindow({ meet, near, onSave, onClose }: {
  meet?: MeetFirst; near: Coord | null; onClose: () => void;
  /** Undefined takes it away. Answers with what is wrong, or ''. */ onSave: (meet: MeetFirst | undefined) => string;
}) {
  const [place, setPlace] = useState(meet?.place ?? ''), [time, setTime] = useState(meet?.time ?? ''), [error, setError] = useState('');
  const save = () => {
    if (!place.trim()) { setError('Add where to meet.'); return; }
    const problem = onSave({ place: place.trim(), time });
    if (problem) setError(problem); else onClose();
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="plain-title">Meet first</DialogTitle><DialogDescription>Somewhere to find each other before the first place.</DialogDescription></DialogHeader>
    <div><label htmlFor="meet-place" className="block text-label">Where</label>
      <div className="mt-2"><AddressInput id="meet-place" value={place} near={near} onChange={(v) => { setPlace(v); setError(''); }} placeholder="Town Hall steps, my place" className="ux-field w-full" /></div></div>
    <div className="relative"><label className="block text-label">Time <span className="text-small font-normal text-muted-foreground">· optional</span>
      <input type="time" className={`ux-field mt-2 w-full ${time ? 'pr-12' : ''}`} value={time} onChange={(e) => { setTime(e.target.value); setError(''); }} /></label>
      {time && <ClearTime onClick={() => { setTime(''); setError(''); }} />}</div>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <button type="button" className="btn-primary w-full" onClick={save}>Save</button>
    {meet && <button type="button" className="btn-ghost w-full text-destructive-text" onClick={() => { onSave(undefined); onClose(); }}><Trash2 size={18} aria-hidden />Don&apos;t meet first</button>}
  </DialogContent></Dialog>;
}
