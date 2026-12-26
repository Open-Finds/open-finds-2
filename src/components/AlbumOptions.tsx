import { useState, type ReactNode } from 'react';
import { Crown, Loader2, LogOut, Pencil, Trash2 } from 'lucide-react';
import { MEMORY_TITLE_MAX, POST_MAX, setAlbumLists, setMemoryPeople, updateMemory, type FriendActivity, type FriendWithProfile } from '../lib/supabase';
import { memoryProblem } from '../lib/memoryPlaces';
import { AlbumPrivacy, MateFaces } from './AlbumChoices';
import { SlideUp } from './SlideUp';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

type Lists = { tiers: boolean; numbers: boolean };
/**
 * Everything about an album in one window, from its three dots (founder, 25 Dec 2026): name, note, which rankings, mates,
 * private or shared. It fits without scrolling: the name and note slide up when asked for (26 Dec). Kept when it closes,
 * however it is closed. A mate can only leave.
 */
export function AlbumOptions({ item, lists, friends, onAddFriends, onSaved, onDelete, onLeave, onClose }: {
  item: FriendActivity; lists: Lists; friends: FriendWithProfile[]; onAddFriends: () => void;
  /** Something changed: read it again. */ onSaved: () => Promise<void>;
  onDelete: () => void; onLeave: () => void; onClose: () => void;
}) {
  const was = (item.people ?? []).map((p) => p.id);
  const [title, setTitle] = useState(item.title ?? ''), [body, setBody] = useState(item.body ?? ''), [shared, setShared] = useState(!!item.shared), [people, setPeople] = useState(was), [show, setShow] = useState(lists);
  /** The name and note as they are being typed. */
  const [words, setWords] = useState<{ title: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const close = async (then?: () => void) => {
    if (busy) return;
    const name = title.trim() || item.title!, about = name !== item.title || body.trim() !== (item.body ?? '') || shared !== !!item.shared;
    const mates = [...people].sort().join() !== [...was].sort().join(), rank = show.tiers !== lists.tiers || show.numbers !== lists.numbers;
    if (about || mates || rank) {
      setBusy(true); setError('');
      try {
        if (about) await updateMemory(item.item_id, { title: name, body, shared });
        if (mates) await setMemoryPeople(item.item_id, people);
        if (rank) await setAlbumLists(item.item_id, show.tiers, show.numbers);
      } catch (e) { setError(memoryProblem(e, 'That could not be saved. Check your connection and try again.')); setBusy(false); return; }
      await onSaved().catch(() => {});
    }
    onClose(); then?.();
  };
  if (!item.is_own) return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Album options</DialogTitle><DialogDescription>{item.display_name} is the host and looks after the name, the friends in it and who can see it. Your own ranking is always yours.</DialogDescription></DialogHeader>
    <button type="button" className="btn-outline w-full text-destructive-text" onClick={() => { onClose(); onLeave(); }}><LogOut size={18} aria-hidden />Leave album</button>
  </DialogContent></Dialog>;
  // Someone in it can be taken out, whether or not we are still friends.
  const others = (item.people ?? []).filter((p) => !friends.some((f) => f.user_id === p.id)).map((p): FriendWithProfile => ({ friendship_id: p.id, user_id: p.id, display_name: p.name, username: '', status: 'accepted', direction: 'incoming', created_at: '' })), known = [...friends, ...others];
  const names = people.flatMap((id) => known.find((f) => f.user_id === id)?.display_name ?? []);
  const leaves = was.some((id) => !people.includes(id)), field = 'ux-field mt-1.5 w-full';
  const list = (on: boolean, name: string, sign: ReactNode, next: Lists) => <button type="button" aria-pressed={on} disabled={busy} onClick={() => setShow(next)} className={`flex min-h-12 items-center justify-center gap-2 rounded-md border-2 px-2 text-small font-semibold ${on ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card'}`}>{sign}{name}</button>;
  return <Dialog open onOpenChange={(o) => { if (!o) void close(); }}><DialogContent className="max-w-md gap-3 overflow-clip" aria-describedby={undefined} onEscapeKeyDown={(e) => { if (words) { e.preventDefault(); setWords(null); } }}>
    <DialogHeader><DialogTitle>Album options</DialogTitle></DialogHeader>
    <button type="button" className="flex min-h-12 w-full items-center gap-3 text-left" disabled={busy} aria-label={`Change the name and note. ${title}`} onClick={() => setWords({ title, body })}><Pencil size={19} className="shrink-0 text-info" aria-hidden />
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{title}</span><span className="block truncate text-small text-muted-foreground">{body.trim() || 'Add a note'}</span></span></button>
    <section aria-labelledby="album-ranking"><h3 id="album-ranking" className="mb-1.5 text-label">Ranking</h3>
      <div className="grid grid-cols-2 gap-2">{list(show.tiers, 'Tier list', <span aria-hidden className="look-heading whitespace-nowrap text-body text-ai">S A B</span>, { ...show, tiers: !show.tiers })}{list(show.numbers, 'Number list', <Crown size={19} strokeWidth={2.4} className="shrink-0 text-info" aria-hidden />, { ...show, numbers: !show.numbers })}</div>
      {!show.tiers && !show.numbers && (lists.tiers || lists.numbers) && <p className="mt-1.5 text-small text-muted-foreground">Just photos now. Everyone's order is kept.</p>}</section>
    <section aria-labelledby="album-mates"><h3 id="album-mates" className="mb-1.5 text-label">Friends in it</h3>
      <MateFaces friends={known} chosen={people} disabled={busy} onChange={setPeople} onAddFriends={() => void close(onAddFriends)} />
      {leaves && <p className="mt-1.5 text-small text-muted-foreground">Their photos and ranking are hidden until you add them back.</p>}</section>
    <div><AlbumPrivacy shared={shared} people={names} disabled={busy} onChange={setShared} />
      {shared && !item.shared && names.length > 0 && <p className="mt-1.5 text-small text-muted-foreground">That includes what other people added. Check with them first.</p>}</div>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void close()}>{busy && <Loader2 size={17} className="animate-spin" aria-hidden />}{busy ? 'Saving…' : 'Done'}</button>
    <button type="button" className="btn-ghost -mb-2 -mt-2 w-full text-destructive-text" disabled={busy} onClick={() => { onClose(); onDelete(); }}><Trash2 size={17} aria-hidden />Delete album</button>
    {words && <SlideUp label="Name and note" onClose={() => setWords(null)}><form onSubmit={(e) => { e.preventDefault(); setTitle(words.title.trim() || item.title!); setBody(words.body); setWords(null); }}>
      <label className="text-label" htmlFor="album-name">Name</label>
      <input id="album-name" className={field} maxLength={MEMORY_TITLE_MAX} value={words.title} onChange={(e) => setWords({ ...words, title: e.target.value })} placeholder={item.title!} />
      <label className="mt-3 block text-label" htmlFor="album-note">Note <span className="font-normal text-muted-foreground">(optional)</span></label>
      <textarea id="album-note" rows={3} className={`${field} py-3`} maxLength={POST_MAX} value={words.body} onChange={(e) => setWords({ ...words, body: e.target.value })} />
      <button type="submit" className="btn-primary mt-3 w-full">Save</button></form></SlideUp>}
  </DialogContent></Dialog>;
}
