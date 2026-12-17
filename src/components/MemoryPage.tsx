import { useState, type ChangeEvent, type ReactNode } from 'react';
import { Bookmark, Check, ImagePlus, Loader2, Lock, LogOut, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import {
  addMemoryPhotos, addMemoryPlace, deleteFriendPost, leaveMemory, MEMORY_PHOTOS_MAX, MEMORY_PLACES_MAX, MEMORY_TITLE_MAX, POST_MAX, removeMemoryItem, setMemoryPeople, updateMemory,
  type FriendActivity, type FriendWithProfile, type MemoryPlace, type MemoryStop,
} from '../lib/supabase';
import { activityDay, everyoneIn, memoryContents, memoryCover, memoryPlacePhoto, nameList } from '../lib/friendActivity';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { isVideo, PHOTOS_AT_ONCE, readyMedia, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { categoryOf, CATEGORY_SHORT } from '../lib/taxonomy';
import { usePostPhotos } from '../lib/usePostPhotos';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { FriendPicker } from './FriendPicker';
import { FullPage } from './FullPage';
import { Media } from './Media';
import { People } from './Memory';
import { PhotoViewer } from './PhotoViewer';
import { PlaceSearch } from './PlaceSearch';
import { ShowToFriends } from './ShowToFriends';
import { VenueThumb } from './VenueThumb';

/** A whole memory. Everyone in it adds photos and places; whoever made it also chooses who is in it and who sees it. */
export function MemoryPage({ item, userId, friends, onBack, onPlace, onSave, onChanged, onGone, onAddFriends, talk, actions }: {
  item: FriendActivity; userId: string; friends: FriendWithProfile[]; onBack: () => void;
  onPlace: (stop: MemoryStop) => void; onSave: (stop: MemoryStop) => void;
  /** Something in it changed: read it again. */
  onChanged: () => Promise<void>;
  /** Deleted, or I left it. */
  onGone: () => void;
  onAddFriends: () => void;
  /** Like and comment, and Save all and Plan this: the same ones as on the card. */
  talk: ReactNode; actions: ReactNode;
}) {
  const album = item.album ?? [], stops = item.stops ?? [], photos = album.map((p) => p.photo);
  const own = memoryCover(item);
  const { links, failed: linksFailed, retry } = usePostPhotos(photos);
  const cover = links?.[photos.indexOf(own[0])] ?? (photos.length ? null : memoryPlacePhoto(item));
  const canAdd = item.is_own || !!item.is_member;
  const [open, setOpen] = useState<'people' | 'places' | 'edit' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [viewing, setViewing] = useState<number | null>(null);
  const [ask, setAsk] = useState<'delete' | 'leave' | null>(null);
  const [draft, setDraft] = useState({ title: '', body: '', shared: false });
  const people = everyoneIn(item, userId);
  const toggle = (what: NonNullable<typeof open>) => { setError(''); setStatus(''); setOpen(open === what ? null : what); };

  /** One change at a time, then the memory as it is now. */
  const change = async (what: string, work: () => Promise<unknown>, otherwise = 'That could not be saved. Check your connection and try again.') => {
    if (busy) return false;
    setBusy(what); setError(''); setStatus('');
    try { await work(); } catch (e) { setError(memoryProblem(e, otherwise)); setBusy(null); return false; }
    // It is saved, whatever happens to reading it again.
    await onChanged().catch(() => setError('Saved, but the page could not refresh. Go back and open it again.'));
    setBusy(null);
    return true;
  };
  const addPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []), files = chosen.slice(0, PHOTOS_AT_ONCE);
    e.target.value = '';
    if (!files.length) return;
    let bad = 0, why = '';
    const done = await change('photos', async () => {
      const blobs: Blob[] = [];
      // One at a time: several big photos at once can be too much for a phone.
      for (const file of files) { try { blobs.push(await readyMedia(file)); } catch (problem) { bad++; why = (problem as Error).message; } }
      if (!blobs.length) throw new Error(why);
      const names = await uploadPostPhotos(userId, blobs);
      try { await addMemoryPhotos(item.item_id, names); } catch (problem) { void removePostPhotos(names); throw problem; }
    }, 'They could not be added. Check your connection and try again.');
    if (done) setStatus(bad ? `${bad} could not be added: ${why} The rest are in.` : chosen.length > files.length ? `The first ${files.length} are in. You can add more.` : 'Added.');
  };
  const addPlace = async (place: MemoryPlace) => {
    if (await change('places', () => addMemoryPlace(item.item_id, place)) && !await keepPlaces([place])) setStatus('Added here, but it could not be put in your venues.');
  };
  const removePhoto = async (id: string) => {
    const photo = album.find((p) => p.id === id);
    await removeMemoryItem(id);
    // Only my own files can be deleted; anyone else's can no longer be seen.
    if (photo?.photo.startsWith(`${userId}/`)) void removePostPhotos([photo.photo]);
    await onChanged().catch(() => setViewing(null));
  };
  const picture = photos.length > 0 || !!cover;

  return <FullPage title={item.title!} onBack={onBack}
    cover={(title) => <div className={picture ? 'aspect-[6/5] max-h-[50dvh] w-full overflow-hidden bg-muted' : 'bg-primary-soft pt-[calc(env(safe-area-inset-top,0px)+72px)] text-primary-soft-foreground'}>
      {cover && <Media name={own[0] ?? ''} url={cover} className="size-full object-cover" />}
      <div className={picture ? 'photo-words absolute inset-x-0 bottom-0 px-4 pb-4 pt-20 sm:px-6' : 'px-4 pb-6 sm:px-6'}>{title}<p className="text-small">{activityDay(item.happened_at)} · {memoryContents(item)}</p></div>
    </div>}
    footer={canAdd && photos.length < MEMORY_PHOTOS_MAX && <label className={`btn-primary btn-lg w-full cursor-pointer focus-within:ring-2 focus-within:ring-ring ${busy ? 'pointer-events-none opacity-60' : ''}`}>
      {busy === 'photos' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ImagePlus size={20} aria-hidden />}{busy === 'photos' ? 'Adding…' : 'Add photos and videos'}
      <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label="Add photos and videos to this memory" disabled={!!busy} onChange={(e) => void addPhotos(e)} /></label>}>
    {item.body && <p className="mt-4 whitespace-pre-line">{item.body}</p>}
    <div className="mt-4 flex items-center gap-3">
      <People people={people} />
      <p className="min-w-0 flex-1 text-small text-muted-foreground">{nameList(people)}</p>
      {item.is_own && <button type="button" className="btn-outline btn-sm min-h-11 shrink-0 text-info" aria-expanded={open === 'people'} onClick={() => toggle('people')}>{open === 'people' ? 'Done' : <><UserPlus size={17} aria-hidden />Add</>}</button>}
    </div>
    {open === 'people' && <section aria-label="Who was there?" className="mt-3 rounded-lg border border-border bg-card px-4 py-3">
      <h2 className="text-label">Who was there?</h2><p className="text-small text-muted-foreground">They can add their own photos and places.</p>
      <FriendPicker friends={friends} chosen={(item.people ?? []).map((p) => p.id)} disabled={!!busy} onAddFriends={onAddFriends} onChange={(ids) => void change('people', () => setMemoryPeople(item.item_id, ids))} />
    </section>}
    {canAdd && <p className="mt-3 flex items-center gap-1.5 text-small text-muted-foreground">{item.shared ? <Users size={15} className="shrink-0" aria-hidden /> : <Lock size={15} className="shrink-0" aria-hidden />}{item.shared ? `All of ${item.is_own ? 'your' : `${item.display_name}'s`} friends can see this.` : 'Only the people in it can see this.'}</p>}
    {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    {status && <p role="status" className="mt-3 text-small text-muted-foreground">{status}</p>}

    {album.length > 0 && <><h2 className="mt-6 text-heading">{photos.some(isVideo) ? 'Photos and videos' : 'Photos'}</h2>
      {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
      <ul className="mt-2 grid grid-cols-3 gap-1">{album.map((p, i) => <li key={p.id} className={i === 0 && album.length > 2 ? 'col-span-2 row-span-2' : ''}>
        <button type="button" className="relative block aspect-square size-full overflow-hidden rounded-sm bg-muted" aria-label={`Open ${isVideo(p.photo) ? 'video' : 'photo'} ${i + 1} of ${album.length}, added by ${p.by === 'You' ? 'you' : p.by}`} onClick={() => setViewing(i)}>
          {links?.[i] && <Media name={p.photo} url={links[i]!} className="size-full object-cover" />}
          {people.length > 1 && <span aria-hidden className="absolute bottom-1 left-1 grid size-6 place-items-center rounded-full border border-card bg-ai-soft text-xs font-extrabold text-ai-soft-foreground">{p.by.charAt(0).toUpperCase()}</span>}
        </button></li>)}</ul></>}
    {talk}

    {(stops.length > 0 || canAdd) && <h2 className="mt-5 text-heading">{canAdd ? 'Where we went' : 'Where they went'}</h2>}
    <ol className="mt-1 divide-y divide-border">{stops.map((stop, i) => {
      const category = categoryOf(stop), Icon = CATEGORY_ICONS[category];
      return <li key={stop.id} className="flex items-center gap-1 py-3">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onPlace(stop)}>
          <span className="relative shrink-0">
            <VenueThumb venueId={stop.id} type={stop.type} photoUrl={stop.photo_url} checked canFetch={false} className="size-20" fallback={<Icon size={28} className="text-info" />} />
            <span aria-hidden className="absolute -left-1 -top-1 grid size-6 place-items-center rounded-full bg-accent-highlight text-xs font-bold text-background">{i + 1}</span>
          </span>
          <span className="min-w-0"><span className="look-heading block text-subheading">{stop.name}</span>
            <span className="block text-small text-muted-foreground">{[suburbOf(stop.address), CATEGORY_SHORT[category]].filter(Boolean).join(' · ')}</span>
            {stop.note && <span className="mt-0.5 block">{stop.note}</span>}</span>
        </button>
        {open === 'places' && stop.can_remove ? <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-destructive-text" aria-label={`Remove ${stop.name}`} disabled={!!busy} onClick={() => void change('places', () => removeMemoryItem(stop.id))}><X size={19} aria-hidden /></button>
          : stop.is_mine ? <span className="grid size-11 shrink-0 place-items-center text-success" role="img" aria-label={`${stop.name} is in your venues`}><Check size={20} aria-hidden /></span>
          : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full bg-info-soft text-info" aria-label={`Save ${stop.name}`} onClick={() => onSave(stop)}><Bookmark size={20} aria-hidden /></button>}
      </li>;
    })}</ol>
    {canAdd && <div className="mt-2">
      <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-info-soft px-4 text-small font-semibold text-info" aria-expanded={open === 'places'} onClick={() => toggle('places')}>{open === 'places' ? 'Done' : <><Plus size={17} aria-hidden />{stops.length ? 'Add or remove a place' : 'Add a place'}</>}</button>
      {open === 'places' && stops.length < MEMORY_PLACES_MAX && <div className="mt-2 rounded-lg border border-border bg-card p-3"><PlaceSearch chosen={stops} disabled={!!busy} onAdd={(place) => void addPlace(place)} /></div>}
    </div>}
    {actions}

    {item.is_own && <div className="mt-6 border-t border-border pt-4">
      <button type="button" className="btn-outline min-h-11 w-full" aria-expanded={open === 'edit'} onClick={() => { setDraft({ title: item.title!, body: item.body ?? '', shared: !!item.shared }); toggle('edit'); }}><Pencil size={17} className="text-info" aria-hidden />{open === 'edit' ? 'Close' : 'Change name, bio or who sees it'}</button>
      {open === 'edit' && <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void change('edit', () => updateMemory(item.item_id, draft)).then((ok) => { if (ok) { setOpen(null); setStatus('Saved.'); } }); }}>
        <label className="text-label" htmlFor="edit-title">Name of the album</label>
        <input id="edit-title" className="ux-field mt-2 w-full" maxLength={MEMORY_TITLE_MAX} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <label className="mt-4 block text-label" htmlFor="edit-body">A little bio</label>
        <textarea id="edit-body" className="ux-field mt-2 min-h-24 w-full py-3" maxLength={POST_MAX} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        <ShowToFriends shared={draft.shared} onChange={(shared) => setDraft({ ...draft, shared })} />
        {draft.shared && !item.shared && people.length > 1 && <p className="mt-2 text-small text-muted-foreground">That includes what other people added. Check with them first.</p>}
        {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
        <button type="submit" className="btn-secondary mt-4 w-full" disabled={!!busy || !draft.title.trim()}>{busy === 'edit' ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="btn-ghost mt-2 w-full text-destructive-text" onClick={() => setAsk('delete')}><Trash2 size={17} aria-hidden />Delete this memory</button>
      </form>}
    </div>}
    {item.is_member && <button type="button" className="btn-ghost mt-6 w-full text-muted-foreground" onClick={() => setAsk('leave')}><LogOut size={17} aria-hidden />Leave this memory</button>}

    {viewing !== null && <PhotoViewer photos={album.map((p, i) => ({ id: p.id, name: p.photo, url: links?.[i] ?? null, by: p.by, can_remove: p.can_remove }))} start={viewing} about={item.title!} onClose={() => setViewing(null)} onRemove={removePhoto} />}
    <ConfirmDialog open={ask === 'delete'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Delete this memory?" body={`It goes for everyone in it, photos included. This can't be undone.`} confirm="Delete memory"
      onConfirm={async () => { await deleteFriendPost(item.item_id); void removePostPhotos(photos.filter((p) => p.startsWith(`${userId}/`))); onGone(); }} />
    <ConfirmDialog open={ask === 'leave'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Leave this memory?" body="The photos and videos you added go with you. The places stay." confirm="Leave"
      onConfirm={async () => { void removePostPhotos(await leaveMemory(item.item_id)); onGone(); }} />
  </FullPage>;
}
