import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchCommentReports, fetchPostReports, resolveCommentReport, resolvePostReport, type CommentReport, type PostReport } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { LoadError } from './LoadError';
import { clearPicture, fetchPlacePictures, fetchPlacesToCheck, fetchReviewsToCheck, settlePlace, settleReviewPhoto, settleReviewReport, usePicture as makePicture, type PlacePicture, type PlaceProblem, type PlaceToCheck, type ReviewToCheck } from '../lib/placeSocial';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '../lib/taxonomy';
import { REVIEW_PHOTOS } from '../lib/postPhotos';
import { PostPhotos } from './PostPhotos';
import { QuokkaLoading } from './Quokka';

const SAID: Record<PlaceProblem, string> = { kind: 'the wrong kind of place', closed: 'closed', details: 'a wrong name, address or photo', not_a_place: 'not somewhere to go out' };

/** Admins: posts, comments and reviews that somebody reported, to keep or remove for everyone, and review photos nobody else sees until they are passed here.
 * Under them, each place's picture: one of those photos, in place of Google's (founder, 27 Dec 2026). */
export function PostReportsPanel() {
  const [reports, setReports] = useState<PostReport[] | null>(null);
  const [comments, setComments] = useState<CommentReport[]>([]);
  const [reviews, setReviews] = useState<ReviewToCheck[]>([]);
  const [pictures, setPictures] = useState<PlacePicture[]>([]);
  const [wrong, setWrong] = useState<PlaceToCheck[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([fetchPostReports(), fetchCommentReports(), fetchReviewsToCheck(), fetchPlacePictures(), fetchPlacesToCheck()]).then(([p, c, r, x, w]) => { setWrong(w); setReports(p); setComments(c); setReviews(r); setPictures(x); }, () => setFailed(true));
  }, []);
  useEffect(load, [load]);
  const resolve = async (postId: string, remove: boolean) => {
    setBusy(postId); setError('');
    try { await resolvePostReport(postId, remove); setReports((now) => now && now.filter((r) => r.post_id !== postId)); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  const resolveComment = async (commentId: string, remove: boolean) => {
    setBusy(commentId); setError('');
    try { await resolveCommentReport(commentId, remove); setComments((now) => now.filter((r) => r.comment_id !== commentId)); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  const settle = async (review: ReviewToCheck, act: () => Promise<void>, after: Partial<ReviewToCheck> | null) => {
    setBusy(review.id); setError('');
    try { await act(); void fetchPlacePictures().then(setPictures, () => {}); setReviews((now) => now.flatMap((r) => { if (r.id !== review.id) return [r]; const next = { ...r, ...after }; return after && (next.reports || next.waiting.length) ? [next] : []; })); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  const place = async (p: PlaceToCheck, keep: boolean, kind?: Category) => {
    setBusy(p.place_id); setError('');
    try { await settlePlace(p.place_id, keep, kind); setWrong((now) => now.filter((x) => x.place_id !== p.place_id)); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  const picture = async (key: string, act: () => Promise<void>) => {
    setBusy(key); setError('');
    try { await act(); setPictures(await fetchPlacePictures()); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  if (failed) return <LoadError onRetry={load} />;
  if (!reports) return <QuokkaLoading />;
  // Two people may report the same post.
  const posts = reports.filter((r, i) => reports.findIndex((x) => x.post_id === r.post_id) === i);
  const reportedComments = comments.filter((r, i) => comments.findIndex((x) => x.comment_id === r.comment_id) === i);
  const places = [...new Map(pictures.map((p) => [p.place_id, p.place]))];
  return <section className="grid gap-3" aria-label="Reports and review photos">
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {!posts.length && !reportedComments.length && !reviews.length && !wrong.length && <p className="rounded-lg border border-border bg-card p-6 text-center text-small text-muted-foreground">Nothing to check.</p>}
    {wrong.map((p) => <article key={p.place_id} aria-label={`${p.name}, reported`} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <h2 className="text-label">{p.name}</h2><p className="text-small text-muted-foreground">{CATEGORY_LABELS[p.category]} · {p.address}</p>
      <p className="mt-2">Reported as {p.reasons.map((r) => SAID[r]).join(', and ')}.</p>
      <p className="mt-1 text-small text-muted-foreground">Reported by {p.reports} · saved by {p.savers}. Taking it out of Discover removes nobody’s save.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-destructive btn-sm" disabled={!!busy} aria-label={`Take ${p.name} out of Discover`} onClick={() => void place(p, false)}>Take out of Discover</button>
        <button type="button" className="btn-outline btn-sm" disabled={!!busy} aria-label={`Keep ${p.name} as it is`} onClick={() => void place(p, true)}>Keep it</button>
        <label className="flex items-center gap-2 text-small">Change kind to<select className="min-h-11 rounded-md border border-input bg-card px-3" aria-label={`Kind of ${p.name}`} disabled={!!busy} value="" onChange={(e) => void place(p, true, e.target.value as Category)}>
          <option value="" disabled>Choose</option>{CATEGORIES.filter((c) => c !== p.category).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select></label>
      </div>
    </article>)}
    {reviews.map((r) => { const others = r.photos.filter((p) => !r.waiting.includes(p)); return <article key={r.id} aria-label={`Review of ${r.place} by ${r.by_name}`} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">Review of {r.place} · {r.by_name} · {r.stars} stars · {activityDay(r.created_at).toLowerCase()}{r.reports > 0 && ` · reported by ${r.reports}`}</p>
      {r.body && <p className="mt-2 whitespace-pre-line">{r.body}</p>}
      {others.length > 0 && <PostPhotos photos={others} about={r.place} bucket={REVIEW_PHOTOS} />}
      {r.waiting.map((photo, i) => <div key={photo} className="mt-3"><p className="text-small font-semibold">New photo: only {r.by_name} sees it until you allow it</p><PostPhotos photos={[photo]} about={r.place} bucket={REVIEW_PHOTOS} />
        <div className="mt-2 flex flex-wrap gap-2">
          {r.shared.includes(photo) && <button type="button" className="btn-secondary btn-sm" disabled={!!busy} aria-label={`Use photo ${i + 1} as the picture of ${r.place}`} onClick={() => void settle(r, () => makePicture({ place_id: r.place_id, review_id: r.id, photo }), { waiting: r.waiting.filter((p) => p !== photo) })}>Use as the place’s picture</button>}
          <button type="button" className="btn-outline btn-sm" disabled={!!busy} aria-label={`Allow photo ${i + 1}`} onClick={() => void settle(r, () => settleReviewPhoto(r.id, photo, true), { waiting: r.waiting.filter((p) => p !== photo) })}>Allow in the review only</button>
          <button type="button" className="btn-destructive btn-sm" disabled={!!busy} aria-label={`Remove photo ${i + 1}`} onClick={() => void settle(r, () => settleReviewPhoto(r.id, photo, false), { photos: r.photos.filter((p) => p !== photo), waiting: r.waiting.filter((p) => p !== photo) })}>Remove photo</button></div></div>)}
      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
        <button type="button" className="btn-destructive btn-sm" disabled={!!busy} onClick={() => void settle(r, () => settleReviewReport(r.id, true), null)}>Remove whole review</button>
        {r.reports > 0 && <button type="button" className="btn-outline btn-sm" disabled={!!busy} onClick={() => void settle(r, () => settleReviewReport(r.id, false), { reports: 0 })}>Keep it</button>}
      </div>
    </article>; })}
    {posts.map((r) => <article key={r.post_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">About {r.name} · reported {activityDay(r.created_at).toLowerCase()} · by {reports.filter((x) => x.post_id === r.post_id).length}</p>
      <p className="mt-2 whitespace-pre-line">{r.body}</p>
      {r.photos?.length > 0 && <PostPhotos photos={r.photos} about={r.name} />}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-destructive btn-sm" disabled={!!busy} onClick={() => void resolve(r.post_id, true)}>Remove post</button>
        <button type="button" className="btn-outline btn-sm" disabled={!!busy} onClick={() => void resolve(r.post_id, false)}>Keep it</button>
      </div>
    </article>)}
    {reportedComments.map((r) => <article key={r.comment_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">Comment · reported {activityDay(r.created_at).toLowerCase()} · by {comments.filter((x) => x.comment_id === r.comment_id).length}</p>
      <p className="mt-2 whitespace-pre-line">{r.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-destructive btn-sm" disabled={!!busy} onClick={() => void resolveComment(r.comment_id, true)}>Remove comment</button>
        <button type="button" className="btn-outline btn-sm" disabled={!!busy} onClick={() => void resolveComment(r.comment_id, false)}>Keep it</button>
      </div>
    </article>)}
    {places.length > 0 && <section aria-labelledby="place-pictures" className="mt-6"><h2 id="place-pictures" className="text-heading">Place pictures</h2>
      <p className="mt-1 text-small text-muted-foreground">People’s photos you allowed. The one you use shows on every card of the place, so Google is not asked for one.</p>
      <div className="mt-3 grid gap-3">{places.map(([id, place]) => { const own = pictures.filter((p) => p.place_id === id); return <article key={id} aria-label={`Pictures of ${place}`} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
        <h3 className="text-label">{place}</h3>{!own.some((p) => p.used) && <p className="text-small text-muted-foreground">Shows Google’s photo now.</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{own.map((p, i) => <li key={p.photo} className="flex flex-col"><div className={p.used ? '[&_button]:ring-2 [&_button]:ring-primary' : ''}><PostPhotos photos={[p.photo]} about={`${place} by ${p.by_name}`} bucket={REVIEW_PHOTOS} /></div>
          <p className="mt-1 text-small text-muted-foreground">{p.used ? <strong className="text-foreground">In use · {p.by_name}</strong> : p.by_name}</p>
          <button type="button" className={`mt-auto btn-sm ${p.used ? 'btn-outline' : 'btn-ai-soft'}`} disabled={!!busy} aria-label={p.used ? `Use Google’s photo for ${place}` : `Use photo ${i + 1} as the picture of ${place}`} onClick={() => void picture(p.photo, () => p.used ? clearPicture(id) : makePicture(p))}>{busy === p.photo && <Loader2 size={16} className="animate-spin" aria-hidden />}{p.used ? 'Use Google’s' : 'Use this one'}</button></li>)}</ul>
      </article>; })}</div></section>}
  </section>;
}
