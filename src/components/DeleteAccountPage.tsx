import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { CONFIRM_WORD, checkAccountDeletion, deleteMyAccount, type DeletionBlock, type DeletionCheck } from '../lib/deleteAccount';
import { LEGAL } from '../lib/legal';
import { navigate } from '../lib/router';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { Skeleton } from './ui/skeleton';
import { Input } from './ui/input';

const FIRST: Record<DeletionBlock, { title: string; text: string; go?: { label: string; path: string } }> = {
  subscription: { title: 'Cancel your subscription first', text: 'Then you will not be charged again. Once it is set to end, come back here. Any time you have left is lost when you delete.', go: { label: 'Open subscription', path: '/subscription' } },
  venue: { title: 'You manage a venue here', text: 'Its page and its billing have to be closed first, or it would keep running without anyone. Ask our team to close it, then come back.', go: { label: 'Open venue dashboard', path: '/venue-portal' } },
  team: { title: 'You are on our team', text: 'Ask an admin to take you off the team first, then come back.' },
};
const part = (heading: string) => LEGAL['delete-account'].parts.find((p) => p.heading === heading)?.list ?? [];

/** What goes, what stays, and a word to type. Nothing happens until then, and it cannot be undone. */
export function DeleteAccountPage({ userId, onBack }: { userId: string; onBack: () => void }) {
  const [found, setFound] = useState<DeletionCheck | null>(null), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  const [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true;
    setFailed(false);
    checkAccountDeletion().then((now) => { if (live) setFound(now); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [retry]);
  const first = found?.blocked ? FIRST[found.blocked] : null, sure = typed.trim().toUpperCase() === CONFIRM_WORD;
  const go = async () => {
    setBusy(true); setProblem('');
    try { await deleteMyAccount(userId); navigate('/'); }
    catch (e) { setProblem(e instanceof Error ? e.message : 'Your account could not be deleted. Please try again.'); setBusy(false); }
  };
  return <FullPage title="Delete my account" onBack={() => { if (!busy) onBack(); }}>
    {failed ? <LoadError className="mt-4" onRetry={() => setRetry(retry + 1)} />
      : !found ? <div role="status" className="mt-4 space-y-3"><span className="sr-only">Checking your account…</span><Skeleton className="h-6 w-2/3" /><Skeleton className="h-40 w-full" /></div>
      : first ? <section className="mt-4"><h3 className="text-heading">{first.title}</h3><p className="mt-2 text-body text-muted-foreground">{first.text}</p>
        {first.go && <button type="button" className="btn-primary mt-4 w-full" onClick={() => { onBack(); navigate(first.go!.path); }}>{first.go.label}</button>}</section>
      : <>
        <p className="mt-2 text-body">This deletes your account for good. It can’t be undone, and we can’t get it back for you.</p>
        {(found.plans > 0 || found.albums_passed_on > 0) && <ul className="mt-4 list-disc space-y-2 pl-5 text-body font-semibold">
          {found.plans > 0 && <li>{found.plans === 1 ? 'A plan you host that is still to come' : `${found.plans} plans you host that are still to come`} will be called off. Everyone who was coming is told.</li>}
          {found.albums_passed_on > 0 && <li>{found.albums_passed_on === 1 ? 'An album' : `${found.albums_passed_on} albums`} friends added to will go to one of them, without your photos and words.</li>}
        </ul>}
        <h3 className="mt-6 text-heading">What goes</h3><ul className="mt-2 list-disc space-y-1.5 pl-5 text-body">{part('What goes').map((t) => <li key={t}>{t}</li>)}</ul>
        <h3 className="mt-6 text-heading">What stays</h3><ul className="mt-2 list-disc space-y-1.5 pl-5 text-body">{part('What stays').map((t) => <li key={t}>{t}</li>)}</ul>
        <form className="mt-8" onSubmit={(e) => { e.preventDefault(); if (sure && !busy) void go(); }}>
          <label htmlFor="delete-word" className="block text-label">Type {CONFIRM_WORD} to confirm</label>
          <Input id="delete-word" className="mt-2" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} aria-describedby={problem ? 'delete-problem' : undefined} aria-invalid={!!problem} />
          {problem && <p id="delete-problem" role="alert" className="mt-2 text-small text-destructive-text">{problem}</p>}
          <button type="submit" className="btn-destructive mt-4 w-full" disabled={!sure || busy}>{busy && <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden />}{busy ? 'Deleting…' : 'Delete my account'}</button>
          <button type="button" className="btn-ghost mt-2 w-full" disabled={busy} onClick={onBack}>Keep my account</button>
        </form></>}
  </FullPage>;
}
