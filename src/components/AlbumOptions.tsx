import { useState } from 'react';
import { Loader2, LogOut, Trash2 } from 'lucide-react';
import { MEMORY_TITLE_MAX, POST_MAX, setAlbumLists, setMemoryPeople, updateMemory, type FriendActivity, type FriendWithProfile } from '../lib/supabase';
import { memoryProblem } from '../lib/memoryPlaces';
import { AlbumPrivacy, KindCard, MateFaces } from './AlbumChoices';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

type Lists = { tiers: boolean; numbers: boolean };
/**
 * Everything about an album in one window, from its three dots (founder, 25 Dec 2026): name, note, which rankings, mates,
 * private or shared. Kept when it closes, however it is closed. A mate can only leave.
 */
export function AlbumOptions({ item, lists, friends, onAddFriends, onSaved, onDelete, onLeave, onClose }: {
  item: FriendActivity; lists: Lists; friends: FriendWithProfile[]; onAddFriends: () => void;
  /** Something changed: read it again. */ onSaved: () => Promise<void>;
  onDelete: () => void; onLeave: () => void; onClose: () => void;
}) {
  const was = (item.people ?? []).map((p) => p.id);
  const [title, setTitle] = useState(item.title ?? ''), [body, setBody] = useState(item.body ?? ''), [shared, setShared] = useState(!!item.shared), [people, setPeople] = useState(was), [show, setShow] = useState(lists);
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
    <DialogHeader><DialogTitle>Album options</DialogTitle><DialogDescription>{item.display_name} is the host and looks after the name, the mates and who can see it. Your own ranking is always yours.</DialogDescription></DialogHeader>
    <button type="button" className="btn-outline min-h-12 w-full text-destructive-text" onClick={() => { onClose(); onLeave(); }}><LogOut size={18} aria-hidden />Leave album</button>
  </DialogContent></Dialog>;
  // Someone in it can be taken out, whether or not we are still friends.
  const others = (item.people ?? []).filter((p) => !friends.some((f) => f.user_id === p.id)).map((p): FriendWithProfile => ({ friendship_id: p.id, user_id: p.id, display_name: p.name, username: '', status: 'accepted', direction: 'incoming', created_at: '' })), known = [...friends, ...others];
  const names = people.flatMap((id) => known.find((f) => f.user_id === id)?.display_name ?? []);
  return <Dialog open onOpenChange={(o) => { if (!o) void close(); }}><DialogContent className="max-w-md" aria-describedby={undefined}>
    <DialogHeader><DialogTitle>Album options</DialogTitle></DialogHeader>
    <div><label className="text-label" htmlFor="album-name">Name</label>
      <input id="album-name" className="ux-field mt-1.5 w-full" maxLength={MEMORY_TITLE_MAX} value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder={item.title!} />
      <label className="mt-3 block text-label" htmlFor="album-note">Note <span className="font-normal text-muted-foreground">(optional)</span></label>
      <textarea id="album-note" rows={2} className="ux-field mt-1.5 w-full py-3" maxLength={POST_MAX} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} /></div>
    <section aria-labelledby="album-ranking"><h3 id="album-ranking" className="mb-1.5 text-label">Ranking</h3>
      <div className="grid grid-cols-2 gap-2"><KindCard tick kind="tiers" on={show.tiers} disabled={busy} onClick={() => setShow({ ...show, tiers: !show.tiers })}>S tier list</KindCard><KindCard tick kind="numbers" on={show.numbers} disabled={busy} onClick={() => setShow({ ...show, numbers: !show.numbers })}>Number list</KindCard></div>
      <p className="mt-1.5 text-small text-muted-foreground">{!show.tiers && !show.numbers ? "Both off: just photos. Everyone's order is kept." : show.tiers && show.numbers ? 'Both on. Swipe between them.' : 'Turn on both to swipe between them.'}</p></section>
    <section aria-labelledby="album-mates"><h3 id="album-mates" className="mb-1.5 text-label">Mates</h3>
      <MateFaces friends={known} chosen={people} disabled={busy} onChange={setPeople} onAddFriends={() => void close(onAddFriends)} />
      {known.length > 0 && <p className="mt-1.5 text-small text-muted-foreground">Tap to add or remove. If you remove someone, their photos and ranking are hidden until you add them back.</p>}</section>
    <div><AlbumPrivacy shared={shared} people={names} disabled={busy} onChange={setShared} />
      {shared && !item.shared && names.length > 0 && <p className="mt-1.5 text-small text-muted-foreground">That includes what other people added. Check with them first.</p>}</div>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <button type="button" className="btn-primary min-h-12 w-full" disabled={busy} onClick={() => void close()}>{busy && <Loader2 size={17} className="animate-spin" aria-hidden />}{busy ? 'Saving…' : 'Done'}</button>
    <button type="button" className="btn-ghost -mt-2 min-h-11 w-full text-destructive-text" disabled={busy} onClick={() => { onClose(); onDelete(); }}><Trash2 size={17} aria-hidden />Delete album</button>
  </DialogContent></Dialog>;
}
