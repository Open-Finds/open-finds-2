import { useCallback, useEffect, useState } from 'react';
import { fetchCommentReports, fetchPostReports, resolveCommentReport, resolvePostReport, type CommentReport, type PostReport } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { LoadError } from './LoadError';
import { fetchReviewsToCheck, settleReviewPhoto, settleReviewReport, type ReviewToCheck } from '../lib/placeSocial';
import { REVIEW_PHOTOS } from '../lib/postPhotos';
import { PostPhotos } from './PostPhotos';
import { QuokkaLoading } from './Quokka';

/** Admins: posts, comments and reviews that somebody reported, to keep or remove for everyone, and review photos nobody else sees until they are passed here. */
export function PostReportsPanel() {
  const [reports, setReports] = useState<PostReport[] | null>(null);
  const [comments, setComments] = useState<CommentReport[]>([]);
  const [reviews, setReviews] = useState<ReviewToCheck[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([fetchPostReports(), fetchCommentReports(), fetchReviewsToCheck()]).then(([p, c, r]) => { setReports(p); setComments(c); setReviews(r); }, () => setFailed(true));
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
    try { await act(); setReviews((now) => now.flatMap((r) => { if (r.id !== review.id) return [r]; const next = { ...r, ...after }; return after && (next.reports || next.waiting.length) ? [next] : []; })); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  if (failed) return <LoadError onRetry={load} />;
  if (!reports) return <QuokkaLoading />;
  // Two people may report the same post.
  const posts = reports.filter((r, i) => reports.findIndex((x) => x.post_id === r.post_id) === i);
  const reportedComments = comments.filter((r, i) => comments.findIndex((x) => x.comment_id === r.comment_id) === i);
  return <section className="grid gap-3" aria-label="Reports and review photos">
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {!posts.length && !reportedComments.length && !reviews.length && <p className="rounded-lg border border-border bg-card p-6 text-center text-small text-muted-foreground">Nothing to check.</p>}
    {reviews.map((r) => { const others = r.photos.filter((p) => !r.waiting.includes(p)); return <article key={r.id} aria-label={`Review of ${r.place} by ${r.by_name}`} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">Review of {r.place} · {r.by_name} · {r.stars} stars · {activityDay(r.created_at).toLowerCase()}{r.reports > 0 && ` · reported by ${r.reports}`}</p>
      {r.body && <p className="mt-2 whitespace-pre-line">{r.body}</p>}
      {others.length > 0 && <PostPhotos photos={others} about={r.place} bucket={REVIEW_PHOTOS} />}
      {r.waiting.map((photo, i) => <div key={photo} className="mt-3"><p className="text-small font-semibold">New photo: only {r.by_name} sees it until you allow it</p><PostPhotos photos={[photo]} about={r.place} bucket={REVIEW_PHOTOS} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={!!busy} aria-label={`Allow photo ${i + 1}`} onClick={() => void settle(r, () => settleReviewPhoto(r.id, photo, true), { waiting: r.waiting.filter((p) => p !== photo) })}>Allow photo</button>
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
  </section>;
}
