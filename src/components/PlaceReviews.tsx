import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronUp, Flag, Loader2, Pencil, Star, Trash2, UserX } from 'lucide-react';
import { activityDay } from '../lib/friendActivity';
import { deleteReview, fetchPlaceReviews, reportReview, REVIEW_MAX, REVIEW_PHOTOS_EACH, saveReview, setReviewerBlocked, type PlaceReview } from '../lib/placeSocial';
import { REVIEW_PHOTOS } from '../lib/postPhotos';
import { usePostPhotos } from '../lib/usePostPhotos';
import { ConfirmDialog } from './ConfirmDialog';
import { Face } from './Face';
import { LoadError } from './LoadError';
import { MoreMenu } from './MoreMenu';
import { PhotoViewer } from './PhotoViewer';
import { PhotoFields, StarPicker, StarsShown, type FormPhoto } from './ReviewFields';

/** How many show before "See all". */
const FEW = 3;
const average = (rows: PlaceReview[]) => rows.length ? Math.round(rows.reduce((sum, r) => sum + r.stars, 0) / rows.length * 10) / 10 : null;

export function WriteReview({ placeId, name, mine, links, startStars = 0, cancel = 'Cancel', bare = false, onDone, onCancel }: { placeId: string; name: string; mine?: PlaceReview; links: Record<string, string | null>;
  startStars?: number; cancel?: string; /** In a window, which is its frame. */ bare?: boolean; onDone: () => void; onCancel: () => void }) {
  const words = useId(), [stars, setStars] = useState(mine?.stars ?? startStars), [body, setBody] = useState(mine?.body ?? ''), [busy, setBusy] = useState(false), [adding, setAdding] = useState(false), [error, setError] = useState('');
  const [photos, setPhotos] = useState<FormPhoto[]>(() => (mine?.photos ?? []).map((photo) => ({ key: photo, url: links[photo] ?? null })));
  const post = async () => {
    if (busy || adding) return;
    if (!stars) { setError('Tap the stars to rate it.'); return; }
    setBusy(true); setError('');
    try {
      await saveReview(placeId, { stars, body, kept: photos.filter((p) => !p.blob).map((p) => p.key), fresh: photos.flatMap((p) => p.blob ?? []), was: mine?.photos ?? [] });
      onDone();
    } catch (e) {
      const { message = '' } = (e ?? {}) as { message?: string };
      setError(/^(You have reviewed|The photos could not)/.test(message) ? message : 'Could not post your review. Check your connection and try again.');
      setBusy(false);
    }
  };
  return <form className={bare ? 'grid gap-4' : 'mt-3 grid gap-4 rounded-lg bg-muted p-4'} aria-label={`Your review of ${name}`} onSubmit={(e) => { e.preventDefault(); void post(); }}>
    <div>{!bare && <h4 className="text-label">How was it?</h4>}<StarPicker value={stars} disabled={busy} onPick={(n) => { setStars(n); setError(''); }} /></div>
    <div><label className="block text-label" htmlFor={words}>What should people know? <span className="text-small font-normal text-muted-foreground">· optional</span></label>
      <textarea id={words} className="ux-field mt-2 min-h-24 w-full py-3" maxLength={REVIEW_MAX} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} placeholder="Order the noodles, skip the dessert…" /></div>
    <PhotoFields photos={photos} max={REVIEW_PHOTOS_EACH} disabled={busy} onChange={setPhotos} onBusy={setAdding} onProblem={setError} />
    <p className="text-small text-muted-foreground">Everyone can see it, with your first name. Photos show once we have checked them, and we may use one as the picture of this place.</p>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <div className="flex gap-2"><button type="button" className="btn-ghost" disabled={busy} onClick={onCancel}>{cancel}</button>
      <button type="submit" className={`${bare ? 'btn-primary' : 'btn-secondary'} flex-1`} disabled={busy || adding}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Posting…' : mine ? 'Save changes' : 'Post review'}</button></div>
  </form>;
}

/**
 * What people who went there say (founder, 27 Dec 2026): stars, words and photos, from anyone, by first name. It opens under the place
 * in For you, never in a window, and is on every venue's page where the map was. One review each.
 */
export function PlaceReviews({ placeId, name, page = false, signedIn = true, onLogin, onChange, onSay, onHide, hidden = false }: {
  placeId: string; name: string; /** On the venue's own page: with a heading and everyone's photos together. */ page?: boolean;
  signedIn?: boolean; onLogin?: () => void; /** How many there are now, and their average. */ onChange?: (reviews: number, stars: number | null) => void;
  /** A short message over the page, with Undo. */ onSay?: (text: string, undo?: () => void, worked?: boolean) => void; /** Closes them, where they opened under a place. */ onHide?: () => void; hidden?: boolean;
}) {
  const [rows, setRows] = useState<PlaceReview[] | null>(null), [failed, setFailed] = useState(false), [writing, setWriting] = useState(false), [all, setAll] = useState(false);
  const [asking, setAsking] = useState<{ what: 'delete' | 'report' | 'block'; review: PlaceReview } | null>(null), [open, setOpen] = useState<number | null>(null);
  const load = useCallback(async () => { setFailed(false); try { setRows(await fetchPlaceReviews(placeId)); } catch { setFailed(true); } }, [placeId]);
  // Again each time they are opened: one may have been written on the place's own page meanwhile.
  useEffect(() => { if (hidden) return; let live = true; setFailed(false); fetchPlaceReviews(placeId).then((r) => { if (live) setRows(r); }, () => { if (live) setFailed(true); }); return () => { live = false; }; }, [placeId, hidden]);
  const box = useRef<HTMLElement>(null);
  /** The form was taller than the review it became: without this the page ends up somewhere below it. */
  const showMine = () => requestAnimationFrame(() => box.current?.querySelector('[data-mine]')?.scrollIntoView?.({ block: 'center', behavior: 'instant' }));
  const changed = async () => { try { const now = await fetchPlaceReviews(placeId); setRows(now); onChange?.(now.length, average(now)); } catch { setFailed(true); } };

  const reviews = rows ?? [], mine = reviews.find((r) => r.is_own), stars = average(reviews), shown = all ? reviews : reviews.slice(0, FEW);
  const photos = reviews.flatMap((r) => r.photos.map((photo) => ({ id: photo, name: photo, by: r.is_own ? 'You' : r.by_name })));
  const { links } = usePostPhotos(photos.map((p) => p.id), REVIEW_PHOTOS), linkOf: Record<string, string | null> = Object.fromEntries(photos.map((p, i) => [p.id, links?.[i] ?? null]));
  const viewer = photos.filter((p) => linkOf[p.id]).map((p) => ({ ...p, url: linkOf[p.id] }));
  const picture = (id: string, by: string, className: string) => linkOf[id] ? <button key={id} type="button" aria-label={`Open a photo by ${by}`} className={`shrink-0 overflow-hidden rounded-md bg-muted ${className}`} onClick={() => setOpen(viewer.findIndex((p) => p.id === id))}><img src={linkOf[id]!} alt="" loading="lazy" className="size-full object-cover" /></button>
    : <span key={id} aria-hidden className={`shrink-0 rounded-md bg-muted ${className}`} />;
  const write = () => { if (signedIn) setWriting(true); else onLogin?.(); };

  return <section ref={box} hidden={hidden} aria-label={`Reviews of ${name}`} className={page ? 'mt-6' : 'mt-2 border-t border-border pt-3'}>
    {page && <div className="flex items-baseline gap-2"><h2 className="text-heading">Reviews</h2>
      {stars !== null && <p className="flex items-center gap-1 text-small text-muted-foreground"><Star size={15} className="text-primary" fill="currentColor" aria-hidden /><strong className="text-foreground tabular-nums">{stars}</strong> from {reviews.length}</p>}</div>}
    {page && photos.length > 1 && <div role="group" aria-label="Everyone’s photos" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">{photos.map((p) => picture(p.id, p.by, 'size-28'))}</div>}
    {failed && !rows ? <LoadError onRetry={() => void load()} /> : !rows ? <p role="status" className="py-2 text-small text-muted-foreground">Loading reviews…</p> : <>
      {!reviews.length && !writing && <p className="mt-1 text-small text-muted-foreground">No reviews yet. Been here? Be the first to say how it was.</p>}
      <ul className="divide-y divide-border">{shown.map((r) => writing && r.is_own ? null : <li key={r.id} data-mine={r.is_own || undefined} className="flex items-start gap-2.5 py-3 [overflow-wrap:anywhere]">
        <Face name={r.is_own ? 'You' : r.by_name} />
        <div className="min-w-0 flex-1"><p className="text-small"><strong>{r.is_own ? 'You' : r.by_name}</strong> <span className="text-muted-foreground">· {activityDay(r.created_at)}{r.edited && ' · edited'}</span></p>
          <StarsShown value={r.stars} />
          {r.body && <p className="mt-0.5 whitespace-pre-line text-body">{r.body}</p>}
          {r.photos.length > 0 && (!page || photos.length === 1) && <div className="mt-2 flex gap-2">{r.photos.map((photo) => picture(photo, r.is_own ? 'You' : r.by_name, 'size-20'))}</div>}
</div>
        {signedIn && <MoreMenu label={r.is_own ? 'More for your review' : `More for ${r.by_name}’s review`} title={r.is_own ? 'Your review' : `${r.by_name}’s review`} about={r.body || undefined} actions={r.is_own
          ? [{ label: 'Edit review', icon: Pencil, onChoose: write }, { label: 'Delete review', icon: Trash2, danger: true, onChoose: () => setAsking({ what: 'delete', review: r }) }]
          : [{ label: 'Report review', hint: 'We look at it, and it goes from your screen', icon: Flag, onChoose: () => setAsking({ what: 'report', review: r }) }, { label: `Block ${r.by_name}`, hint: 'You won’t see any of their reviews', icon: UserX, danger: true, onChoose: () => setAsking({ what: 'block', review: r }) }]} />}
      </li>)}</ul>
      {!all && reviews.length > FEW && <button type="button" className="btn-ai-soft mb-2" onClick={() => setAll(true)}>See all {reviews.length} reviews</button>}
      {writing ? <WriteReview placeId={placeId} name={name} mine={mine} links={linkOf} onCancel={() => setWriting(false)} onDone={() => { setWriting(false); onSay?.(mine ? 'Your review is updated' : 'Thanks, your review is up', undefined, true); void changed().then(showMine); }} />
        : (!mine || (onHide && reviews.length > 0)) && <div className="mt-2 flex flex-wrap items-center gap-2">
          {!mine && <button type="button" className="btn-ai-soft" onClick={write}><Pencil size={18} aria-hidden />Write a review</button>}
          {onHide && reviews.length > 0 && <button type="button" className="btn-ai-soft" onClick={onHide}><ChevronUp size={18} aria-hidden />Hide reviews</button>}</div>}
    </>}

    <ConfirmDialog open={asking?.what === 'delete'} onOpenChange={(o) => { if (!o) setAsking(null); }} title="Delete your review?" body="Its stars, words and photos go for everyone. This can't be undone." confirm="Delete review"
      onConfirm={async () => { await deleteReview(asking!.review.id); onSay?.('Your review is deleted.'); void changed(); }} />
    <ConfirmDialog open={asking?.what === 'report'} onOpenChange={(o) => { if (!o) setAsking(null); }} title="Report this review?" body="The Unsaved team will look at it, and you won't see it again. They aren't told." confirm="Report review"
      onConfirm={async () => { await reportReview(asking!.review.id); onSay?.("Thanks. We'll take a look."); void changed(); }} />
    <ConfirmDialog open={asking?.what === 'block'} onOpenChange={(o) => { if (!o) setAsking(null); }} title={`Block ${asking?.review.by_name ?? 'them'}?`} body="You won't see their reviews on any place. They aren't told." confirm="Block"
      onConfirm={async () => { const { id, by_name } = asking!.review; await setReviewerBlocked(id, true); onSay?.(`${by_name} is blocked.`, () => { void setReviewerBlocked(id, false).then(changed, () => onSay('That didn’t work. Try again.')); }); void changed(); }} />
    {open !== null && open >= 0 && <PhotoViewer photos={viewer} start={open} about={name} onClose={() => setOpen(null)} />}
  </section>;
}
