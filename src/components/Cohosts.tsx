import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { useSwipeDown } from '../lib/useSwipeDown';
import { addPlanCohost, fetchFriends, fetchPlanCohosts, removePlanCohost, type FriendWithProfile, type PlanCohost } from '../lib/supabase';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from './ui/sheet';

/**
 * Co-hosts on the Event summary (founder, 7 Dec). The host adds in-app friends
 * who can then edit the event; the database enforces who may do what.
 */
export function Cohosts({ planId, cohosts, isHost, myId, onChange, trailing }: {
  planId: string; cohosts: PlanCohost[]; isHost: boolean; myId?: string;
  onChange: (next: PlanCohost[]) => void;
  /** Shown on the right of the same row (the host's Public/Private switch). */
  trailing?: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const [friends, setFriends] = useState<FriendWithProfile[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  // Slide down to close, like Quick Find (founder, 7 Dec: no X on pop-ups).
  const swipe = useSwipeDown(() => setPicking(false));
  const refresh = async () => onChange(await fetchPlanCohosts(planId));
  const openPicker = async () => {
    setError(''); setPicking(true);
    try { setFriends((await fetchFriends()).filter((f) => f.status === 'accepted')); }
    catch { setFriends([]); setError('Your friends could not be loaded.'); }
  };
  const add = async (f: FriendWithProfile) => {
    setBusy(f.user_id); setError('');
    try { await addPlanCohost(planId, f.user_id); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not add this co-host.'); }
    finally { setBusy(null); }
  };
  const remove = async (c: PlanCohost) => {
    setBusy(c.user_id); setError('');
    try { await removePlanCohost(planId, c.user_id); await refresh(); }
    catch { setError('Could not remove this co-host.'); }
    finally { setBusy(null); }
  };
  if (!isHost && !cohosts.length && !trailing) return null;
  const available = (friends ?? []).filter((f) => !cohosts.some((c) => c.user_id === f.user_id));
  // One row (founder, 7 Dec): a small "+ Co-host" on the left, the Public/Private switch on the right.
  // No explanation text on the page; the add sheet says what a co-host can do.
  return <section className="mt-4" aria-labelledby="cohosts-heading">
    <div className="flex items-center justify-between gap-3">
      {/* Co-host is purple (founder, 8 Dec), the app's soft-purple button style. */}
      {isHost
        ? <button className="btn-ai-soft btn-sm shrink-0" onClick={() => void openPicker()} disabled={cohosts.length >= 5} aria-label={cohosts.length >= 5 ? 'Up to 5 co-hosts' : 'Add co-host'}><Plus size={16} /> Co-host</button>
        : <span />}
      {trailing}
    </div>
    {error && !picking && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
    {cohosts.length > 0 && <>
      <h2 id="cohosts-heading" className="mb-2 mt-3 text-label text-muted-foreground">Co-hosts</h2>
      <ul className="space-y-2">{cohosts.map((c) => <li key={c.user_id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-2">
      <span className="min-w-0 truncate font-medium text-foreground">{c.display_name}{c.user_id === myId && ' (you)'}</span>
      {(isHost || c.user_id === myId) && <button className="btn-ghost btn-sm shrink-0 text-destructive-text" disabled={busy === c.user_id} onClick={() => void remove(c)}
        aria-label={c.user_id === myId ? 'Stop co-hosting this event' : `Remove ${c.display_name} as co-host`}>{c.user_id === myId ? 'Step down' : <X size={16} />}</button>}
    </li>)}</ul></>}
    <Sheet open={picking} onOpenChange={setPicking}><SheetContent side="bottom" closeButton={false} style={swipe.style} className="pt-2 lg:mx-auto lg:max-w-xl">
      <div {...swipe.handlers} data-testid="cohost-grab" className="-mx-5 -mt-2 cursor-grab select-none px-5 pt-2 active:cursor-grabbing">
        <div className="flex flex-col items-center gap-1 pb-3" aria-hidden>
          <span className="h-1.5 w-12 rounded-full bg-border" />
          <span className="flex items-center gap-1 text-caption text-muted-foreground"><ChevronDown size={14} />Slide down to close</span>
        </div>
        <SheetHeader className="pr-0"><SheetTitle>Add a co-host</SheetTitle><SheetDescription>Co-hosts can change the details and stops. Only you can cancel the event.</SheetDescription></SheetHeader>
      </div>
      {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
      {friends === null ? <p role="status" className="mt-4 text-small text-muted-foreground">Loading your friends…</p>
        : !available.length ? <p className="mt-4 text-small text-muted-foreground">{friends.length ? 'All your friends are already co-hosts.' : 'Add friends in the app first, then make them co-hosts.'}</p>
        : <ul className="mt-4 max-h-[50vh] space-y-2 overflow-y-auto">{available.map((f) => <li key={f.user_id}>
          <button className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2 text-left" disabled={!!busy || cohosts.length >= 5} onClick={() => void add(f)}>
            <span className="min-w-0"><span className="block truncate font-medium">{f.display_name}</span>{f.username && <span className="block truncate text-small text-muted-foreground">@{f.username}</span>}</span>
            <span className="shrink-0 text-small text-primary-text">{busy === f.user_id ? 'Adding…' : <span className="inline-flex items-center gap-1"><Check size={14} />Add</span>}</span>
          </button></li>)}</ul>}
    </SheetContent></Sheet>
  </section>;
}
