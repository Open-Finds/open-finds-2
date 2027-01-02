import { useCallback, useEffect, useState } from 'react';
import { Check, Link2, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchFriends, fetchInvitedUserIdsForPlan, inviteUserToPlan, type FriendWithProfile } from '../lib/supabase';
import { takePlanWith } from '../lib/planWith';
import { useJustDone } from '../lib/useJustDone';
import { SavingButton } from './DrawnTick';
import { Face } from './Face';
import { LoadError } from './LoadError';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Skeleton } from './ui/skeleton';

/** Invites friends in the app to a plan. `onShareLink`: also a button to send its link (the event page, founder 8 Dec). */
export function InviteFriendsModal({ open, onClose, planId, onShareLink, note, justMade = false }: { /** What someone with only the link still needs. */ note?: string; open: boolean; onClose: () => void; planId: string; onShareLink?: () => void; /** The plan was made a moment ago: this is its next step (founder, 30 Dec 2026). */ justMade?: boolean }) {
  const { session } = useAuth(), userId = session?.user.id;
  const [friends, setFriends] = useState<FriendWithProfile[] | null>(null), [invited, setInvited] = useState<Set<string>>(new Set()), [chosen, setChosen] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [sent, saySent, clearSent] = useJustDone();
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [all, already] = await Promise.all([fetchFriends(), fetchInvitedUserIdsForPlan(planId)]);
      const mine = all.filter((f) => f.status === 'accepted'); setFriends(mine); setInvited(already);
      // Started from a friend's page: they are ticked already (founder, 2 Jan 2027).
      const withWhom = justMade ? takePlanWith() : null;
      if (withWhom && mine.some((f) => f.user_id === withWhom) && !already.has(withWhom)) setChosen(new Set([withWhom]));
    } catch { setFailed(true); }
  }, [planId, justMade]);
  useEffect(() => { if (open && userId) { setChosen(new Set()); setProblem(''); clearSent(); void load(); } }, [open, userId, load, clearSent]);

  const toggle = (id: string) => { clearSent(); setProblem(''); setChosen((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; }); };
  const send = async () => {
    const ids = [...chosen].filter((id) => !invited.has(id));
    if (!ids.length) return;
    setBusy(true); setProblem('');
    // Together, not one after the other. Whoever could not be invited stays ticked.
    const done = await Promise.allSettled(ids.map((id) => inviteUserToPlan(planId, id)));
    const went = ids.filter((_, i) => done[i].status === 'fulfilled'), left = ids.filter((id) => !went.includes(id));
    setInvited((now) => new Set([...now, ...went])); setChosen(new Set(left)); setBusy(false);
    if (left.length) setProblem(went.length ? `${left.length} could not be invited. Try them again.` : 'Your invitations could not be sent. Check your connection and try again.'); else saySent();
  };
  const free = (friends ?? []).filter((f) => !invited.has(f.user_id)), all = free.length > 0 && free.every((f) => chosen.has(f.user_id));

  return <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent>
    <DialogHeader><DialogTitle>{justMade ? "Who's coming?" : 'Invite friends'}</DialogTitle><DialogDescription>{justMade ? 'Your plan is ready. When a friend says yes, it goes in their Plans too.' : session ? 'They get a notification in the app.' : 'Sign in to invite friends in the app.'}</DialogDescription></DialogHeader>
    {!session ? null : failed ? <LoadError onRetry={() => void load()} /> : !friends ? <div role="status" className="space-y-2"><span className="sr-only">Loading your friends…</span><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
      : !friends.length ? <p className="text-body text-muted-foreground">No friends yet. Open You, then Add friends.</p> : <>
        {free.length > 1 && <button type="button" className="-my-2 min-h-11 justify-self-start text-left text-small font-semibold text-info" onClick={() => { clearSent(); setChosen(all ? new Set() : new Set(free.map((f) => f.user_id))); }}>{all ? 'Clear' : 'Select all'}</button>}
        <ul aria-label="Friends" className="max-h-[46dvh] divide-y divide-border overflow-y-auto overscroll-contain">{friends.map((f) => { const already = invited.has(f.user_id), on = chosen.has(f.user_id);
          return <li key={f.user_id}><button type="button" role="checkbox" aria-checked={already || on} disabled={already} onClick={() => toggle(f.user_id)} className="flex min-h-14 w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <Face name={f.display_name} /><span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="block text-label">{f.display_name}</span>{f.username && <span className="block text-small text-muted-foreground">@{f.username}</span>}</span>
            {already ? <span className="flex shrink-0 items-center gap-1 text-small text-muted-foreground"><Check size={16} aria-hidden />Invited</span> : <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>{on && <Check size={15} strokeWidth={3} />}</span>}</button></li>; })}</ul></>}
    {problem && <p role="alert" className="text-small text-destructive-text">{problem}</p>}
    {session && !!friends?.length && <SavingButton className={`${onShareLink ? 'btn-ai-soft' : 'btn-primary'} w-full`} busy={busy} done={sent} doneWords="Invitations sent" disabled={!chosen.size && !sent} onClick={() => void send()}><Send size={18} aria-hidden />{chosen.size ? `Send invitations (${chosen.size})` : 'Send invitations'}</SavingButton>}
    {onShareLink && <button type="button" className="btn-primary w-full" onClick={onShareLink}><Link2 size={18} aria-hidden />Share link</button>}
    {onShareLink && note && <p className="-mt-2 text-center text-small text-muted-foreground">{note}</p>}
    {justMade && <button type="button" className="btn-ghost w-full" onClick={onClose}>{sent ? 'Done' : 'Not now'}</button>}
  </DialogContent></Dialog>;
}
