import { useCallback, useEffect, useState } from 'react';
import { fetchCommentReports, fetchPostReports, resolveCommentReport, resolvePostReport, type CommentReport, type PostReport } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { LoadError } from './LoadError';
import { PostPhotos } from './PostPhotos';
import { QuokkaLoading } from './Quokka';

/** Admins: friends' posts and comments that somebody reported. Keep it, or remove it for everyone. */
export function PostReportsPanel() {
  const [reports, setReports] = useState<PostReport[] | null>(null);
  const [comments, setComments] = useState<CommentReport[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([fetchPostReports(), fetchCommentReports()]).then(([p, c]) => { setReports(p); setComments(c); }, () => setFailed(true));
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
  if (failed) return <LoadError onRetry={load} />;
  if (!reports) return <QuokkaLoading />;
  // Two people may report the same post.
  const posts = reports.filter((r, i) => reports.findIndex((x) => x.post_id === r.post_id) === i);
  const reportedComments = comments.filter((r, i) => comments.findIndex((x) => x.comment_id === r.comment_id) === i);
  return <section className="grid gap-3" aria-label="Reported posts and comments">
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {!posts.length && !reportedComments.length && <p className="rounded-lg border border-border bg-card p-6 text-center text-small text-muted-foreground">No reported posts or comments.</p>}
    {posts.map((r) => <article key={r.post_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">About {r.name} · reported {activityDay(r.created_at).toLowerCase()} · by {reports.filter((x) => x.post_id === r.post_id).length}</p>
      <p className="mt-2 whitespace-pre-line">{r.body}</p>
      {r.photos?.length > 0 && <PostPhotos photos={r.photos} about={r.name} />}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-destructive btn-sm min-h-11" disabled={!!busy} onClick={() => void resolve(r.post_id, true)}>Remove post</button>
        <button type="button" className="btn-outline btn-sm min-h-11" disabled={!!busy} onClick={() => void resolve(r.post_id, false)}>Keep it</button>
      </div>
    </article>)}
    {reportedComments.map((r) => <article key={r.comment_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">Comment · reported {activityDay(r.created_at).toLowerCase()} · by {comments.filter((x) => x.comment_id === r.comment_id).length}</p>
      <p className="mt-2 whitespace-pre-line">{r.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-destructive btn-sm min-h-11" disabled={!!busy} onClick={() => void resolveComment(r.comment_id, true)}>Remove comment</button>
        <button type="button" className="btn-outline btn-sm min-h-11" disabled={!!busy} onClick={() => void resolveComment(r.comment_id, false)}>Keep it</button>
      </div>
    </article>)}
  </section>;
}
