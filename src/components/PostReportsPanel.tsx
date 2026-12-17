import { useCallback, useEffect, useState } from 'react';
import { fetchPostReports, resolvePostReport, type PostReport } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { LoadError } from './LoadError';
import { QuokkaLoading } from './Quokka';

/** Admins: friends' posts that somebody reported. Keep the post, or remove it for everyone. */
export function PostReportsPanel() {
  const [reports, setReports] = useState<PostReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    fetchPostReports().then(setReports, () => setFailed(true));
  }, []);
  useEffect(load, [load]);
  const resolve = async (postId: string, remove: boolean) => {
    setBusy(postId); setError('');
    try { await resolvePostReport(postId, remove); setReports((now) => now && now.filter((r) => r.post_id !== postId)); }
    catch { setError('That could not be saved. Try again.'); } finally { setBusy(''); }
  };
  if (failed) return <LoadError onRetry={load} />;
  if (!reports) return <QuokkaLoading />;
  // Two people may report the same post.
  const posts = reports.filter((r, i) => reports.findIndex((x) => x.post_id === r.post_id) === i);
  return <section className="grid gap-3" aria-label="Reported posts">
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {!posts.length && <p className="rounded-lg border border-border bg-card p-6 text-center text-small text-muted-foreground">No reported posts.</p>}
    {posts.map((r) => <article key={r.post_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <p className="text-small text-muted-foreground">About {r.name} · reported {activityDay(r.created_at).toLowerCase()} · by {reports.filter((x) => x.post_id === r.post_id).length}</p>
      <p className="mt-2 whitespace-pre-line">{r.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-destructive btn-sm min-h-11" disabled={!!busy} onClick={() => void resolve(r.post_id, true)}>Remove post</button>
        <button type="button" className="btn-outline btn-sm min-h-11" disabled={!!busy} onClick={() => void resolve(r.post_id, false)}>Keep it</button>
      </div>
    </article>)}
  </section>;
}
