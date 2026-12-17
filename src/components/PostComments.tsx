import { useCallback, useEffect, useState } from 'react';
import { Flag, Loader2, Trash2 } from 'lucide-react';
import { addPostComment, COMMENT_MAX, deletePostComment, fetchPostComments, reportPostComment, type PostComment } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadError } from './LoadError';
import { QuokkaLoading } from './Quokka';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** The comments on one post, oldest first, and a place to add one. */
export function PostComments({ postId, about, onCount, onClose }: {
  postId: string; about: string;
  /** How many there are now, for the number on the card. */
  onCount: (count: number) => void;
  onClose: () => void;
}) {
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [deleting, setDeleting] = useState<PostComment | null>(null);
  const [reporting, setReporting] = useState<PostComment | null>(null);

  const show = useCallback((rows: PostComment[]) => { setComments(rows); onCount(rows.length); }, [onCount]);
  const load = useCallback(async () => {
    setFailed(false);
    try { show(await fetchPostComments(postId)); } catch { setFailed(true); }
  }, [postId, show]);
  useEffect(() => { void load(); }, [load]);

  const send = async () => {
    if (!body.trim() || busy) return;
    setBusy(true); setError(''); setStatus('');
    try {
      await addPostComment(postId, body);
      setBody('');
      await load();
    } catch (e) {
      const { message = '', code } = (e ?? {}) as { message?: string; code?: string };
      setError(message.startsWith('You have commented a lot') ? message
        // Deleted, or no longer friends, since the list loaded.
        : code === '42501' || code === '23503' ? 'This post is no longer there.' : 'Could not send. Check your connection and try again.');
    } finally { setBusy(false); }
  };
  const drop = (comment: PostComment) => show((comments ?? []).filter((c) => c.id !== comment.id));

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">Comments</DialogTitle>
        <DialogDescription>About {about}</DialogDescription>
      </DialogHeader>
      {failed && !comments ? <LoadError onRetry={() => void load()} /> : !comments ? <QuokkaLoading label="Loading comments…" />
        : !comments.length ? <p className="text-small text-muted-foreground">No comments yet. Say something nice.</p>
        : <ul className="divide-y divide-border" aria-label="Comments">{comments.map((c) => <li key={c.id} className="flex items-start gap-2 py-2 [overflow-wrap:anywhere]">
          <div className="min-w-0 flex-1 py-1">
            <p className="text-small"><strong>{c.is_own ? 'You' : c.display_name}</strong> <span className="text-muted-foreground">· {activityDay(c.created_at)}</span></p>
            <p className="whitespace-pre-line">{c.body}</p>
          </div>
          {!c.is_own && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Report ${c.display_name}'s comment`} onClick={() => setReporting(c)}><Flag size={16} aria-hidden /></button>}
          {c.can_delete && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={c.is_own ? 'Delete your comment' : `Delete ${c.display_name}'s comment`} onClick={() => setDeleting(c)}><Trash2 size={16} aria-hidden /></button>}
        </li>)}</ul>}
      {status && <p role="status" className="text-small text-muted-foreground">{status}</p>}
      <div>
        <label className="text-label" htmlFor="comment-body">Add a comment</label>
        <textarea id="comment-body" className="ux-field mt-2 min-h-20 w-full py-3" maxLength={COMMENT_MAX} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby="comment-hint" />
        <p id="comment-hint" className="mt-1 text-small text-muted-foreground">Friends of whoever posted this can see it.</p>
      </div>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <button type="button" className="btn-primary w-full" disabled={busy || !body.trim()} onClick={() => void send()}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy ? 'Sending…' : 'Send'}</button>
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }} title="Delete this comment?" body="It disappears for everyone. This can't be undone." confirm="Delete comment"
        onConfirm={async () => { if (deleting) { await deletePostComment(deleting.id); drop(deleting); } }} />
      <ConfirmDialog open={!!reporting} onOpenChange={(o) => { if (!o) setReporting(null); }} title="Report this comment?" body="The Unsaved team will look at it, and you won't see it again. They aren't told." confirm="Report comment"
        onConfirm={async () => { if (reporting) { await reportPostComment(reporting.id); drop(reporting); setStatus("Thanks. We'll take a look."); } }} />
    </DialogContent>
  </Dialog>;
}
