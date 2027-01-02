import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, Loader2, MapPin, Users } from 'lucide-react';
import { askToJoin, fetchFriendEvent, type FriendEvent } from '../lib/supabase';
import { NO_DATE } from '../lib/noDate';
import { navigate } from '../lib/router';
import { formatTime } from '../lib/time';
import { suburbOf } from '../lib/venuePage';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { QuokkaLoading } from './Quokka';

/** A friend's public event, opened from Discover (founder, 17 Dec): its day and places, and a way to ask to join. */
export function FriendEventPage({ itemId, title, isOwn, onBack }: { itemId: string; title: string; isOwn: boolean; onBack: () => void }) {
  const [event, setEvent] = useState<FriendEvent | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setFailed(false);
    try { setEvent(await fetchFriendEvent(itemId)); } catch { setFailed(true); }
  }, [itemId]);
  useEffect(() => { void load(); }, [load]);
  const ask = async () => {
    setBusy(true); setError('');
    try { await askToJoin(itemId); setEvent((now) => now && { ...now, asked: true }); } catch { setError('That could not be sent. Check your connection and try again.'); } finally { setBusy(false); }
  };
  const days = new Set(event?.stops.map((s) => s.day)).size > 1;
  return <FullPage title={title} onBack={onBack} footer={event && <>
    {error && <p role="alert" className="mb-2 text-small text-destructive-text">{error}</p>}
    {event.plan_id ? <button type="button" className="btn-primary btn-lg w-full" onClick={() => navigate(`/plan/${event.plan_id}`)}>Open event</button>
      : event.asked ? <p role="status" className="flex min-h-12 items-center justify-center gap-2 text-center font-semibold"><Check size={18} className="shrink-0 text-success" aria-hidden />You asked to join. We'll tell you if {event.host_name || 'the host'} says yes.</p>
      : <button type="button" className="btn-primary btn-lg w-full" disabled={busy} onClick={() => void ask()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Asking…' : 'Ask to join'}</button>}
  </>}>
    {failed ? <LoadError className="mt-6" onRetry={() => void load()} /> : event === undefined ? <QuokkaLoading label="Opening the event…" />
      : event === null ? <p className="mt-6 text-center text-muted-foreground">This event is no longer open to friends.</p> : <>
      {isOwn && <p className="mt-4 text-small text-muted-foreground">This is what your friends see.</p>}
      <div className="mt-4 grid gap-2 rounded-lg border border-border bg-card p-4">
        <p className="flex items-start gap-2 text-subheading"><CalendarDays size={20} className="mt-0.5 shrink-0 text-info" aria-hidden />{event.date === NO_DATE ? 'Day to be decided' : new Date(`${event.date}T00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        {event.start_time && <p className="tabular-nums">{formatTime(event.start_time)}{event.end_time && ` – ${formatTime(event.end_time)}`}</p>}
        {event.host_name && <p className="text-small text-muted-foreground">Hosted by <span className="font-semibold text-foreground">{event.host_name}</span></p>}
        <p className="flex items-center gap-2 text-small text-muted-foreground"><Users size={16} aria-hidden />{event.going === 0 ? 'Nobody has answered yet' : `${event.going} going`}</p>
      </div>
      {event.stops.length > 0 && <><h2 className="mt-6 text-heading">The plan</h2>
        <ol className="mt-1 divide-y divide-border">{event.stops.map((s, i) => <li key={i} className="flex items-start gap-3 py-3">
          <MapPin size={18} className="mt-1 shrink-0 text-info" aria-hidden />
          <div className="min-w-0"><p className="look-heading text-subheading">{s.name}</p><p className="text-small text-muted-foreground">{[days && `Day ${s.day}`, s.time && formatTime(s.time), suburbOf(s.address)].filter(Boolean).join(' · ')}</p></div>
        </li>)}</ol></>}
    </>}
  </FullPage>;
}
