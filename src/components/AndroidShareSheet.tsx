import { aiSaveMayNotify } from '../lib/notificationSettings';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AiSaveDialog } from './AiSaveDialog';
import { ScreenshotSaveDialog } from './ScreenshotSaveDialog';
import type { PlanVenues } from './PlanVenuesDialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { LoginPage } from '../pages/Login';
import { useAuth } from '../context/AuthContext';
import { nativeShare, sourceUrl, type AndroidShare, type SharedVenue, type SharedVenueProgress } from '../lib/aiSave';
import { linkFromShare } from '../lib/shareTarget';
import { dropPendingShare, isOn, keepPendingShare, readCached } from '../lib/mdSettings';

const title = 'AI Save or Create Plan';

function parseShareLink(text: string | undefined) {
  try {
    const link = linkFromShare(new URLSearchParams({ text: text ?? '' }));
    return link ? sourceUrl(link) : null;
  } catch {
    return null;
  }
}

function restoreProgress(value: string | undefined, owner: string | undefined): SharedVenueProgress | undefined {
  if (!value || !owner) return;
  try {
    const checkpoint = JSON.parse(value);
    if (checkpoint.owner === owner) return checkpoint.progress;
  } catch { /* The original link can still be used. */ }
}

export function AndroidShareSheet({ initialShare }: { initialShare: AndroidShare }) {
  const { session, loading } = useAuth();
  const owner = session?.user.id;
  const [share, setShare] = useState(initialShare);
  const [error, setError] = useState('');
  const [closeRequest, setCloseRequest] = useState(0);
  const link = parseShareLink(share.text);
  const initialProgress = useMemo(() => restoreProgress(share.checkpoint, owner), [share.checkpoint, owner]);
  const dismiss = () => { void nativeShare.dismiss({ id: share.id }).catch(() => {}); };
  /** MD's Settings, tracker 2: before anyone is signed in, the last account on this phone decides. Off by default. */
  const keepSignedOut = isOn(readCached(owner), 'keepSignedOutShares');

  // Kept on the phone while the session is checked or nobody is signed in; once signed in, AI Save keeps it under Notifications.
  useEffect(() => {
    if (!link) return;
    if (owner) dropPendingShare(link);
    else if (keepSignedOut) keepPendingShare({ link, sharedText: share.text, at: Date.now() });
  }, [link, owner, keepSignedOut, share.text]);
  const planError = error && <p role="alert" className="fixed inset-x-4 top-8 z-[60] rounded-lg bg-card p-3">{error}</p>;

  useEffect(() => {
    let active = true;
    const read = async () => {
      const value = await nativeShare.getShare();
      if (!active || !value.id) return;
      setError('');
      setShare(current => current.id === value.id ? current : { ...value, id: value.id! });
    };
    const listener = nativeShare.addListener('incoming', () => { void read().catch(() => {}); });
    void listener.then(() => { if (active) return read(); }).catch(() => {});
    // The back button while a search is running: the search screen decides how to close.
    const back = nativeShare.addListener('close', () => setCloseRequest(count => count + 1));
    return () => {
      active = false;
      void listener.then(handle => handle.remove()).catch(() => {});
      void back.then(handle => handle.remove()).catch(() => {});
    };
  }, []);

  // The planner is in the app itself, so the venues are handed over to it.
  const openPlan: PlanVenues = (venue, more) => {
    void nativeShare.openPlan({ id: share.id, value: JSON.stringify({ owner, venue, ...(more?.length ? { more } : {}) }) })
      .catch(() => setError('Could not open the planner. Try again.'));
  };

  // Screenshots instead of a link: their own screen (the link flow below is unchanged).
  if (!link && share.images && owner && !loading) return <>
    {planError}
    <ScreenshotSaveDialog key={share.id + ':' + owner} count={share.images}
    loadImages={async () => (await nativeShare.getImages({ id: share.id })).images ?? []} onClose={dismiss} onPlan={openPlan} closeRequest={closeRequest}
    onOpenPlan={planId => {
      void nativeShare.openPlan({ id: share.id, value: JSON.stringify({ owner, planId }) })
        .catch(() => setError('Could not open the plan. Find it under Events.'));
    }}
    onWorking={working => { void nativeShare.working({ id: share.id, working }).catch(() => {}); }}
    onBackground={async () => (await nativeShare.background({ id: share.id })).moved}
    onReady={found => { void nativeShare.ready({ id: share.id, found, notify: aiSaveMayNotify() }).catch(() => {}); }} />
  </>;

  if (link && owner && !loading) return <>
    {planError}
    <AiSaveDialog key={share.id + ':' + owner} compact link={link} sharedText={share.text} onClose={dismiss} closeRequest={closeRequest}
      onWorking={working => { void nativeShare.working({ id: share.id, working }).catch(() => {}); }}
      onBackground={async () => (await nativeShare.background({ id: share.id })).moved}
      onReady={(found, saved) => { void nativeShare.ready({ id: share.id, found, saved, notify: aiSaveMayNotify() }).catch(() => {}); }}
      initialProgress={initialProgress}
      onProgress={({ candidates, verified, identification }) => {
        if (!candidates && !verified && !identification?.metadata) return;
        // Keep source evidence for verification retries across activity recreation.
        const venueProgress = { candidates, verified };
        const value = JSON.stringify({
          owner,
          progress: verified ? venueProgress : { ...venueProgress, identification },
        });
        void nativeShare.remember({
          id: share.id,
          value: value.length <= 32_000 ? value : JSON.stringify({ owner, progress: venueProgress }),
        }).catch(() => {});
      }}
      // MD's Settings, tracker 17: open a plan just made here in the app.
      onOpenPlan={planId => {
        void nativeShare.openPlan({ id: share.id, value: JSON.stringify({ owner, planId }) })
          .catch(() => setError('Could not open the plan. Find it under Events.'));
      }}
      onPlan={openPlan}
    />
  </>;

  return <Dialog open onOpenChange={open => { if (!open) dismiss(); }}>
    <DialogContent>
      <img className="size-8 rounded-lg" src="/icon-512.png" alt="The Unsaved" />
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{!link && !share.images ? 'Share a venue link or screenshots of a post to continue.'
        : loading ? (keepSignedOut && link ? 'Checking your session… This link is kept on this phone.' : 'Checking your session…')
        : link && keepSignedOut ? "Saved on this phone. Sign in now, or later in the app, and it's added to your account." : link ? 'Sign in to continue with this link.' : 'Sign in to continue with these screenshots.'}</DialogDescription>
      {(link || !!share.images) && !loading && <LoginPage compact />}
    </DialogContent>
  </Dialog>;
}

export function PendingAndroidSharePlan({ owner, onPlan, onOpenPlan }: {
  owner: string; onPlan: PlanVenues; onOpenPlan?: (planId: string) => void;
}) {
  const handler = useRef({ onPlan, onOpenPlan });
  handler.current = { onPlan, onOpenPlan };
  useEffect(() => {
    let active = true;
    const read = async () => {
      const { value } = await nativeShare.takePlan();
      if (!active || !value) return;
      const plan = JSON.parse(value);
      if (plan.owner !== owner) return;
      const usable = (v?: SharedVenue) => !!v?.name && !!v.address;
      if (typeof plan.planId === 'string') handler.current.onOpenPlan?.(plan.planId);
      else if (usable(plan.venue)) handler.current.onPlan(plan.venue, Array.isArray(plan.more) ? plan.more.filter(usable) : undefined);
    };
    const listener = nativeShare.addListener('plan', () => { void read().catch(() => {}); });
    void listener.then(() => { if (active) return read(); }).catch(() => {});
    return () => {
      active = false;
      void listener.then(handle => handle.remove()).catch(() => {});
    };
  }, [owner]);
  return null;
}
