import { useState } from 'react';
import { CalendarPlus, Check, Palette, Share2, Trash2, type LucideIcon } from 'lucide-react';
import type { Labels } from '../lib/sharedCalendar';
import { codeFor, EVENT_COLORS, tokenColor, type EventColor, type EventKind } from '../lib/eventColors';
import { planToCalendarEvent } from '../lib/calendar';
import { isUndecided } from '../lib/noDate';
import { fetchStops, type Plan, type Stop } from '../lib/supabase';
import { CalendarExportDialog } from './AddToCalendar';
import { eventDay } from './EventCard';
import { EventShareSheet } from './EventShareSheet';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** The "⋯" on an event in the Calendar (founder, 23 Dec): share it, add it to another calendar, change its colour or cancel it. */
export function EventMenu({ plan, kind, color, labels, signedIn, canCancel, onColor, onColours, onCancel, onClose }: {
  plan: Plan & { isGuest: boolean };
  kind: EventKind;
  color?: EventColor;
  labels?: Labels;
  /** Colours for whole kinds, and names for their own. */
  onColours?: () => void;
  signedIn: boolean;
  canCancel: boolean;
  /** null: back to the automatic colour. */
  onColor: (color: EventColor | null) => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<'menu' | 'color' | 'share' | 'calendar'>('menu');
  const [stops, setStops] = useState<Stop[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The same rules as the event page: a private event is shared by its host and co-hosts only.
  const isPublic = plan.guests_can_invite !== false;
  const canShare = !plan.isGuest || isPublic;
  const openWithStops = async (next: 'share' | 'calendar') => {
    setBusy(true); setError('');
    try { setStops(await fetchStops(plan.id)); setView(next); }
    catch { setError("Couldn't load this event. Check your connection and try again."); }
    finally { setBusy(false); }
  };

  if (view === 'share') return <EventShareSheet open plan={plan} stops={stops} onClose={onClose} allowInvite={signedIn && canShare} />;
  if (view === 'calendar') return <CalendarExportDialog open events={[planToCalendarEvent(plan, stops)]} name={plan.title} onClose={onClose} />;

  const item = (Icon: LucideIcon, label: string, onClick: () => void, { note = '', disabled = false, className = '' } = {}) => (
    <li><button type="button" disabled={disabled || busy} onClick={onClick}
      className={`flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 ${className}`}>
      <Icon size={20} aria-hidden className="shrink-0" />
      <span className="min-w-0"><span className="block text-body">{label}</span>{note && <span className="block text-small text-muted-foreground">{note}</span>}</span>
    </button></li>
  );

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <DialogTitle className="pr-8 [overflow-wrap:anywhere]">{view === 'color' ? 'Change colour' : plan.title}</DialogTitle>
        <DialogDescription>{view === 'color' ? 'Only you see this colour.' : eventDay(plan.date)}</DialogDescription>
      </DialogHeader>
      {view === 'color' ? <><div role="group" aria-label="Colour" className="grid grid-cols-3 gap-2">
        {[null, ...EVENT_COLORS].map((option) => {
          const { label, token } = codeFor(kind, option, labels);
          const chosen = (color ?? null) === option;
          return <button key={option ?? 'auto'} type="button" aria-pressed={chosen} onClick={() => { onColor(option); onClose(); }}
            className={`flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-md border-2 text-small transition-colors hover:bg-muted ${chosen ? 'border-foreground' : 'border-border'}`}>
            <span aria-hidden className="grid size-7 place-items-center rounded-full text-card" style={{ background: tokenColor(token) }}>{chosen && <Check size={16} strokeWidth={3} />}</span>
            <span className="max-w-full truncate px-1">{option ? label : 'Automatic'}</span>
          </button>;
        })}
      </div>{signedIn && onColours && <button type="button" className="btn-ghost w-full text-info" onClick={onColours}>Set a colour for every birthday, trip and more</button>}</> : <>
        <ul className="-mx-2 divide-y divide-border">
          {!plan.canceled && item(Share2, 'Share', () => void openWithStops('share'), { disabled: !canShare, note: canShare ? '' : 'Only the host can share a private event' })}
          {!plan.canceled && item(CalendarPlus, 'Add to calendar', () => void openWithStops('calendar'), { disabled: isUndecided(plan), note: isUndecided(plan) ? 'Pick a date first' : '' })}
          {item(Palette, 'Change colour', () => setView('color'))}
          {canCancel && item(Trash2, 'Cancel event', onCancel, { className: 'text-destructive-text' })}
        </ul>
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      </>}
    </DialogContent>
  </Dialog>;
}
