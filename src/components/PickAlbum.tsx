import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { ACTIVITY_PAGE, fetchMyMemories, MEMORY_PHOTOS_MAX, type FriendActivity } from '../lib/supabase';
import type { Shot } from '../lib/albums';
import { usePostPhotos } from '../lib/usePostPhotos';
import { LoadError } from './LoadError';
import { Media } from './Media';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** Every album I made or am in, a page at a time. */
async function allAlbums(): Promise<FriendActivity[]> {
  const all: FriendActivity[] = [];
  for (let page = 0; page < 20; page++) {
    const rows = await fetchMyMemories(all[all.length - 1]);
    all.push(...rows);
    if (rows.length < ACTIVITY_PAGE) break;
  }
  return all;
}

/** Which album the chosen photos go to: all of them move there, or a copy of each (founder, 26 Dec 2026). */
export function PickAlbum({ photos, copy, onDone, onClose }: {
  photos: Shot[]; copy: boolean;
  /** Does it. Says why when it could not be done. */ onDone: (to: FriendActivity, photos: Shot[]) => Promise<string | null>; onClose: () => void;
}) {
  const [albums, setAlbums] = useState<FriendActivity[] | null>(null), [failed, setFailed] = useState(false), [again, setAgain] = useState(0);
  const [to, setTo] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { let on = true; setFailed(false); allAlbums().then((all) => { if (on) setAlbums(all); }, () => { if (on) setFailed(true); }); return () => { on = false; }; }, [again]);
  // The ones they are all in already have nothing to gain.
  const rows = (albums ?? []).map((item) => ({ item, coming: photos.filter((p) => p.post_id !== item.item_id) })).filter((r) => r.coming.length);
  const covers = rows.map((r) => r.item.album?.[0]?.photo ?? ''), { links } = usePostPhotos(covers.filter(Boolean)), linkOf = (name: string) => links?.[covers.filter(Boolean).indexOf(name)];
  const chosen = rows.find((r) => r.item.item_id === to), n = chosen?.coming.length ?? photos.length, what = `${n} ${n === 1 ? 'photo' : 'photos'}`;
  const go = async () => {
    setBusy(true); setError('');
    const problem = await onDone(chosen!.item, chosen!.coming);
    if (problem) { setError(problem); setBusy(false); }
  };
  return <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}><DialogContent className="max-w-sm gap-3">
    <DialogHeader><DialogTitle>{copy ? 'Add to album' : 'Move to album'}</DialogTitle><DialogDescription>{photos.length === 1 ? copy ? 'It stays in its album too.' : 'It leaves the album it is in now.' : copy ? 'They stay in their album too.' : 'They leave the album they are in now.'}</DialogDescription></DialogHeader>
    {failed ? <LoadError onRetry={() => setAgain(again + 1)} /> : !albums ? <Loader2 className="mx-auto my-6 animate-spin text-muted-foreground" role="img" aria-label="Loading your albums" />
      : !rows.length ? <p>You have no other album yet. Start one first, then come back.</p>
      : <div role="radiogroup" aria-label="Album" className="-mx-1 max-h-[46dvh] overflow-y-auto overscroll-contain px-1">{rows.map(({ item, coming }) => {
        const on = to === item.item_id, count = item.album?.length ?? 0, full = count + coming.length > MEMORY_PHOTOS_MAX, cover = item.album?.[0]?.photo, url = cover && linkOf(cover);
        return <button key={item.item_id} type="button" role="radio" aria-checked={on} disabled={busy || full} onClick={() => setTo(item.item_id)} className={`flex min-h-16 w-full items-center gap-3 border-t border-border px-2 py-2 text-left first:border-0 disabled:opacity-60 ${on ? 'rounded-md !border-transparent ring-[3px] ring-inset ring-primary' : ''}`}>
          <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">{url && <Media name={cover} url={url} className="size-full object-cover" />}</span>
          <span className="min-w-0 flex-1"><strong className="block truncate">{item.title}</strong><span className="block text-small text-muted-foreground">{full ? `No room: an album holds ${MEMORY_PHOTOS_MAX}` : item.shared ? `All of ${item.is_own ? 'your' : `${item.display_name}'s`} friends see it` : item.is_own && !item.people?.length ? 'Only you see it' : 'The mates in it see it'}</span></span>
          {on && <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={15} strokeWidth={3} /></span>}</button>; })}</div>}
    {!copy && chosen?.coming.some((p) => p.comments || p.likes) && <p className="text-small text-muted-foreground">Comments and loves from people who aren't in that album will be removed.</p>}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {rows.length > 0 && !failed && <button type="button" className="btn-primary w-full" disabled={!chosen || busy} onClick={() => void go()}>{busy && <Loader2 size={17} className="animate-spin" aria-hidden />}{busy ? copy ? 'Adding…' : 'Moving…' : `${copy ? 'Add' : 'Move'} ${what}`}</button>}
  </DialogContent></Dialog>;
}
