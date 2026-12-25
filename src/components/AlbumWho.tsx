import { useState } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import type { FriendWithProfile } from '../lib/supabase';
import type { Shot } from '../lib/albums';
import { memoryProblem } from '../lib/memoryPlaces';
import { MateFaces } from './AlbumChoices';
import { Face } from './Face';
import { Media } from './Media';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const SHOWN = 3;
/** Everyone in an album, each with the photos they are tagged in; the host adds more mates here too (founder, 26 Dec 2026). */
export function AlbumWho({ people, shots, on, link, canTag, friends, host, onAdd, onAddFriends, onOpen, onAll, onClose }: {
  people: { id: string; name: string; me: boolean }[]; shots: Shot[]; /** Who is on a photo. */ on: (shot: Shot) => string[]; link: (photo: string) => string | null | undefined; canTag: boolean;
  friends: FriendWithProfile[]; /** Who looks after the album, when that isn't me. */ host: string | null; /** Lets these mates in too. Only for the host. */ onAdd?: (ids: string[]) => Promise<void>; onAddFriends: () => void;
  onOpen: (id: string, among: string[]) => void; /** All of one person's photos. */ onAll: (person: string) => void; onClose: () => void;
}) {
  const any = shots.some((s) => on(s).length);
  const [picking, setPicking] = useState(false), [chosen, setChosen] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const left = friends.filter((f) => !people.some((p) => p.id === f.user_id));
  const back = () => { setPicking(false); setChosen([]); setError(''); };
  const add = async () => {
    setBusy(true); setError('');
    try { await onAdd!(chosen); back(); } catch (e) { setError(memoryProblem(e, 'They could not be added. Check your connection and try again.')); }
    setBusy(false);
  };
  if (picking) return <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Add mates</DialogTitle><DialogDescription>They can see this album and add their own photos.</DialogDescription></DialogHeader>
    {friends.length > 0 && !left.length ? <div><p>All your friends are already in it.</p><button type="button" className="btn-outline mt-3 min-h-11" onClick={onAddFriends}>Find more friends</button></div>
      : <div className="max-h-[46dvh] overflow-y-auto overscroll-contain"><MateFaces friends={left} chosen={chosen} disabled={busy} onChange={setChosen} onAddFriends={onAddFriends} /></div>}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <div className="flex gap-2"><button type="button" className="btn-outline min-h-12 flex-1" disabled={busy} onClick={back}>Back</button>
      {left.length > 0 && <button type="button" className="btn-primary min-h-12 flex-[1.4]" disabled={busy || !chosen.length} onClick={() => void add()}>{busy && <Loader2 size={17} className="animate-spin" aria-hidden />}{busy ? 'Adding…' : chosen.length > 1 ? `Add ${chosen.length} mates` : 'Add to album'}</button>}</div>
  </DialogContent></Dialog>;
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Who is in it</DialogTitle><DialogDescription>{any ? 'Tap a photo to open it.' : canTag ? 'Open a photo and tap Tag mates to say who is in it.' : 'Nobody is tagged yet.'}</DialogDescription></DialogHeader>
    <ul aria-label="People" className="-mx-1 max-h-[52dvh] overflow-y-auto overscroll-contain px-1">{people.map((p) => { const theirs = shots.filter((s) => on(s).includes(p.id)), ids = theirs.map((s) => s.id);
      return <li key={p.id} className="flex min-h-16 items-center gap-2.5 border-t border-border py-2 first:border-0"><Face name={p.me ? 'You' : p.name} className="size-10" />
        <span className="min-w-0 flex-1"><strong className="block truncate">{p.me ? 'You' : p.name}</strong><span className="block text-small text-muted-foreground">{theirs.length ? `${theirs.length} ${theirs.length === 1 ? 'photo' : 'photos'}` : 'No tags yet'}</span></span>
        <span className="flex shrink-0 gap-1.5">{theirs.slice(0, theirs.length > SHOWN ? SHOWN - 1 : SHOWN).map((s) => { const url = link(s.photo); return <button key={s.id} type="button" className="relative size-11 overflow-hidden rounded-md bg-muted" aria-label={`Open photo ${shots.indexOf(s) + 1}, with ${p.me ? 'you' : p.name}`} onClick={() => onOpen(s.id, ids)}>
          {url && <Media name={s.photo} url={url} className="size-full object-cover" />}</button>; })}
          {theirs.length > SHOWN && <button type="button" className="grid size-11 place-items-center rounded-md bg-info-soft text-small font-bold text-info" aria-label={`All ${theirs.length} photos with ${p.me ? 'you' : p.name}`} onClick={() => onAll(p.id)}>+{theirs.length - SHOWN + 1}</button>}</span></li>; })}</ul>
    {onAdd ? <button type="button" className="btn-outline min-h-12 w-full text-info" onClick={() => setPicking(true)}><UserPlus size={18} aria-hidden />Add mates</button>
      : canTag && host && <p className="text-small text-muted-foreground">Only {host}, the host, can add more mates.</p>}
  </DialogContent></Dialog>;
}
