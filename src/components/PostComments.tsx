import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Flag, Loader2, Pencil, Send, Trash2 } from 'lucide-react';
import { MoreWindow, type MoreAction } from './MoreMenu';
import { addPostComment, COMMENT_MAX, deletePostComment, editPostComment, fetchPostComments, reportPostComment, type PostComment } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { Face } from './Face';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadError } from './LoadError';
import { MoreMenu } from './MoreMenu';

/** The comments on one post, oldest first, and a place to add one. Opens in place, under the post (founder, 17 Dec: no window). */
export function PostComments({ postId, photoId, seenBy, onCount, label = 'Comments', fill = false }: {
  postId: string;
  /** One photo's comments instead of the whole post's. */
  photoId?: string;
  label?: string;
  /** Under a photo in an album: it fills the panel, only the list scrolls, and the box to write in stays. */
  fill?: boolean;
  /** Who can read them. */
  seenBy: string;
  /** How many there are now, for the number on the card. */
  onCount: (count: number) => void;
}) {
  const hint = useId();
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [deleting, setDeleting] = useState<PostComment | null>(null);
  /** My comment being changed, and its new words. */
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [editError, setEditError] = useState(''), [about, setAbout] = useState<PostComment | null>(null);
  const [reporting, setReporting] = useState<PostComment | null>(null);

  const show = useCallback((rows: PostComment[]) => { setComments(rows); onCount(rows.length); }, [onCount]);
  const load = useCallback(async () => {
    setFailed(false);
    try { show(await fetchPostComments(postId, photoId)); } catch { setFailed(true); }
  }, [postId, photoId, show]);
  useEffect(() => { void load(); }, [load]);
  // A chat shows what was said last.
  const list = useRef<HTMLUListElement>(null), count = comments?.length ?? 0;
  useEffect(() => { if (fill && list.current) list.current.scrollTop = list.current.scrollHeight; }, [fill, count]);

  const send = async () => {
    if (!body.trim() || busy) return;
    setBusy(true); setError(''); setStatus('');
    try {
      await addPostComment(postId, body, photoId);
      setBody('');
      await load();
    } catch (e) {
      const { message = '', code } = (e ?? {}) as { message?: string; code?: string };
      setError(message.startsWith('You have commented a lot') ? message
        // Deleted, or no longer friends, since the list loaded.
        : code === '42501' || code === '23503' ? 'This post is no longer there.' : 'Could not send. Check your connection and try again.');
    } finally { setBusy(false); }
  };
  const saveEdit = async () => {
    const { id, body: words } = editing!, was = comments?.find((c) => c.id === id);
    if (!words.trim() || busy) return;
    if (words.trim() === was?.body) { setEditing(null); return; }
    setBusy(true); setEditError(''); setStatus('');
    try {
      await editPostComment(id, words);
      setComments((now) => now && now.map((c) => c.id === id ? { ...c, body: words.trim(), edited: true } : c));
      setEditing(null);
    } catch (e) { setEditError((e as { code?: string } | null)?.code === 'P0002' ? 'This comment is no longer there.' : 'Could not save. Check your connection and try again.'); }
    setBusy(false);
  };
  const actionsOf = (c: PostComment): MoreAction[] => [
    ...(c.is_own ? [{ label: 'Edit comment', icon: Pencil, onChoose: () => { setEditError(''); setEditing({ id: c.id, body: c.body }); } }] : [{ label: 'Report comment', icon: Flag, onChoose: () => setReporting(c) }]),
    ...(c.can_delete ? [{ label: 'Delete comment', icon: Trash2, danger: true, onChoose: () => setDeleting(c) }] : [])];
  const drop = (comment: PostComment) => show((comments ?? []).filter((c) => c.id !== comment.id));

  return <section aria-label={label} className={fill ? 'flex min-h-0 flex-1 flex-col' : 'mt-1 border-t border-border pt-2'}>
      <p id={hint} className="shrink-0 text-small text-muted-foreground">{seenBy}{comments?.some((c) => c.can_delete && !c.is_own) && ' Tap any comment to delete it.'}</p>
      {!count ? <div className="flex-1 py-3">{failed && !comments ? <LoadError onRetry={() => void load()} /> : <p role={comments ? undefined : 'status'} className="text-small text-muted-foreground">{comments ? 'No comments yet. Say something nice.' : 'Loading comments…'}</p>}</div>
        : <ul ref={list} className={fill ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain' : ''}>{comments!.map((c) => <li key={c.id} className="flex items-start gap-2 py-2 [overflow-wrap:anywhere]">
          <Face name={c.is_own ? 'You' : c.display_name} className="mt-1 size-8" />
          <div className={`min-w-0 ${editing?.id === c.id ? 'flex-1' : 'mr-auto'} rounded-lg rounded-tl-sm bg-muted px-3 py-2`}>
            <p className="text-small"><strong>{c.is_own ? 'You' : c.display_name}</strong> <span className="text-muted-foreground">· {activityDay(c.created_at)}{c.edited && ' · edited'}</span></p>
            {editing?.id === c.id ? <form className="mt-1" onSubmit={(e) => { e.preventDefault(); void saveEdit(); }}>
              <textarea autoFocus rows={2} className="ux-field w-full" aria-label="Edit your comment" maxLength={COMMENT_MAX} value={editing.body} onChange={(e) => setEditing({ id: c.id, body: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); } }} />
              {editError && <p role="alert" className="mt-1 text-small text-destructive-text">{editError}</p>}
              <div className="mt-2 flex gap-2"><button type="button" className="btn-outline btn-sm flex-1" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn-secondary btn-sm flex-1" disabled={busy || !editing.body.trim()}>{busy ? 'Saving…' : 'Save'}</button></div></form>
              /* A tap does the same as the dots, which were easy to miss (founder, 2 Jan 2027). A screen reader has the dots. */
              : <p className="cursor-pointer whitespace-pre-line" onClick={() => { if (!busy && !window.getSelection()?.toString()) setAbout(c); }}>{c.body}</p>}
          </div>
          {editing?.id !== c.id && <MoreMenu label={c.is_own ? 'More for your comment' : `More for ${c.display_name}'s comment`} title={c.is_own ? 'Your comment' : `${c.display_name}'s comment`} about={c.body} disabled={busy} actions={actionsOf(c)} />}
        </li>)}</ul>}
      {status && <p role="status" className="text-small text-muted-foreground">{status}</p>}
      <form className="mt-2 grid shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input className="ux-field w-full rounded-full px-5" aria-label="Add a comment" placeholder="Say something…" maxLength={COMMENT_MAX} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby={hint} />
        <button type="submit" className="grid size-12 place-items-center rounded-full bg-primary-gradient text-primary-foreground disabled:opacity-50" aria-label="Send" disabled={busy || !body.trim()}>{busy ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Send size={20} aria-hidden />}</button>
      </form>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      {about && <MoreWindow title={about.is_own ? 'Your comment' : `${about.display_name}'s comment`} about={about.body} actions={actionsOf(about)} onClose={() => setAbout(null)} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }} title="Delete this comment?" body="It disappears for everyone. This can't be undone." confirm="Delete comment"
        onConfirm={async () => { if (deleting) { await deletePostComment(deleting.id); drop(deleting); } }} />
      <ConfirmDialog open={!!reporting} onOpenChange={(o) => { if (!o) setReporting(null); }} title="Report this comment?" body="The Unsaved team will look at it, and you won't see it again. They aren't told." confirm="Report comment"
        onConfirm={async () => { if (reporting) { await reportPostComment(reporting.id); drop(reporting); setStatus("Thanks. We'll take a look."); } }} />
  </section>;
}
