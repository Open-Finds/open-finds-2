import { useState, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowRight, Bookmark, Check, ChevronLeft, Loader2, MapPin } from 'lucide-react';
import type { FriendActivity, OutingStop } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { ignoreMenu } from '../lib/menuTouch';
import { categoryOf, CATEGORY_SHORT } from '../lib/taxonomy';
import { usePostPhotos } from '../lib/usePostPhotos';
import { suburbOf } from '../lib/venuePage';
import { PersonInitial } from './PersonInitial';
import { PostPhotos } from './PostPhotos';
import { VenueThumb } from './VenueThumb';

const count = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
/** Without photos of its own, an outing wears a photo of one of its places. */
const placePhoto = (item: FriendActivity) => item.stops!.find((s) => s.photo_url)?.photo_url ?? null;

/** The round picture of a friend who has been out lately. */
export function OutingBubble({ item, onOpen }: { item: FriendActivity; onOpen: () => void }) {
  const { links } = usePostPhotos((item.photos ?? []).slice(0, 1));
  const url = links?.[0] ?? placePhoto(item);
  return <button type="button" className="w-[4.5rem] shrink-0 text-center text-small" aria-label={`${item.display_name}: ${item.title}`} onClick={onOpen}>
    <span className="mx-auto grid size-16 place-items-center overflow-hidden rounded-full border-[3px] border-primary bg-card p-[3px]">
      {url ? <img src={url} alt="" referrerPolicy="no-referrer" className="size-full rounded-full object-cover" /> : <PersonInitial name={item.display_name} />}
    </span>
    <span className="mt-1 block truncate">{item.display_name.split(' ')[0]}</span>
  </button>;
}

/** Save every place I don't have yet, or plan the same outing. */
export function OutingActions({ item, onSaveAll, onPlan }: { item: FriendActivity; onSaveAll: () => Promise<void>; onPlan: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const stops = item.stops!, left = stops.filter((s) => !s.is_mine).length;
  const save = async () => {
    setBusy(true); setFailed(false);
    try { await onSaveAll(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return <>
    <div className="grid grid-cols-2 gap-2">
      {left
        ? <button type="button" className="btn-outline btn-sm min-h-11 text-info" disabled={busy} aria-label={`Save the places in ${item.title}`} onClick={() => void save()}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Bookmark size={16} aria-hidden />}{busy ? 'Saving…' : left === 1 ? 'Save' : left === stops.length ? `Save all ${left}` : `Save ${left} more`}</button>
        : <span role="status" className="inline-flex min-h-11 items-center justify-center gap-1.5 text-small font-semibold text-success"><Check size={16} aria-hidden />In your venues</span>}
      <button type="button" aria-label={`Plan ${item.title}`} onClick={onPlan}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-accent-highlight bg-card text-small font-extrabold text-accent-highlight">Plan this <ArrowRight size={16} aria-hidden /></button>
    </div>
    {failed && <p role="alert" className="mt-2 text-small text-destructive-text">Some places could not be saved. Try again.</p>}
  </>;
}

/** An outing on the Discover page: its photos, large, then a few words and its places. The caller draws who and the buttons. */
export function OutingCard({ item, onOpen, onPlace }: { item: FriendActivity; onOpen: () => void; onPlace: (stop: OutingStop) => void }) {
  const photos = item.photos ?? [];
  const { links, failed, retry } = usePostPhotos(photos.slice(0, 4));
  const cover = links?.[0] ?? (photos.length ? null : placePhoto(item));
  const small = photos.slice(1, 4);
  const words = <>
    <span className="look-heading block text-title [overflow-wrap:anywhere]">{item.title}</span>
    <span className="block text-small">{count(item.stops!.length)}</span>
  </>;
  return <>
    <button type="button" className="-mx-4 mt-3 block w-[calc(100%+2rem)] text-left" aria-label={`Open ${item.title}`} onClick={onOpen}>
      {photos.length || cover ? <>
        <span className="relative block aspect-[5/4] overflow-hidden bg-muted">
          {cover && <img src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />}
          <span className="photo-words absolute inset-x-0 bottom-0 block px-4 pb-4 pt-16">{words}</span>
        </span>
        {small.length > 0 && <span className={`mt-0.5 grid gap-0.5 ${['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3'][small.length]}`}>{small.map((name, i) => {
          const more = i === 2 ? photos.length - 4 : 0;
          return <span key={name} className="relative block h-24 overflow-hidden bg-muted">
            {links?.[i + 1] && <img src={links[i + 1]!} alt="" loading="lazy" className="size-full object-cover" />}
            {more > 0 && <span className="photo-words absolute inset-0 grid place-items-center text-heading font-bold tabular-nums">+{more}</span>}
          </span>;
        })}</span>}
      </> : <span className="block bg-primary-soft px-4 py-6 text-primary-soft-foreground">{words}</span>}
    </button>
    {failed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {item.body && <p className="mt-3 line-clamp-3 whitespace-pre-line">{item.body}</p>}
    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`Places in ${item.title}`}>{item.stops!.map((stop, i) => <li key={i} className="max-w-full">
      <button type="button" className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-ai-soft px-3 text-left text-small font-semibold text-ai-soft-foreground" onClick={() => onPlace(stop)}>
        <MapPin size={15} className="shrink-0" aria-hidden /><span className="min-w-0 truncate">{stop.name}</span>
      </button>
    </li>)}</ul>
  </>;
}

/** A whole outing: the story, each place with its tip, and every photo. Covers the page, like a venue does. */
export function OutingPage({ item, onClose, onPlace, onSave, talk, actions }: {
  item: FriendActivity; onClose: () => void;
  onPlace: (stop: OutingStop) => void; onSave: (stop: OutingStop) => void;
  /** Like and comment, and Save all and Plan this: the same ones as on the card. */
  talk: ReactNode; actions: ReactNode;
}) {
  const photos = item.photos ?? [];
  const { links } = usePostPhotos(photos.slice(0, 1));
  const cover = links?.[0] ?? (photos.length ? null : placePhoto(item));
  return <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Content aria-describedby={undefined} onInteractOutside={ignoreMenu}
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true }); }}
        className="fixed inset-0 z-50 bg-background text-foreground outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-8 motion-reduce:animate-none">
        <div className="h-full overflow-y-auto overscroll-contain">
          <div className="venue-room mx-auto w-full max-w-2xl pb-32 [overflow-wrap:anywhere]">
            <div className={`relative ${photos.length || cover ? 'aspect-[6/5] max-h-[55dvh] w-full overflow-hidden bg-muted' : 'bg-primary-soft pt-[calc(env(safe-area-inset-top,0px)+72px)] text-primary-soft-foreground'}`}>
              {cover && <img src={cover} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />}
              <div className={photos.length || cover ? 'photo-words absolute inset-x-0 bottom-0 px-4 pb-4 pt-20 sm:px-6' : 'px-4 pb-6 sm:px-6'}>
                <DialogPrimitive.Title className="text-title">{item.title}</DialogPrimitive.Title>
                <p className="text-small">{item.is_own ? 'You' : item.display_name} · {activityDay(item.happened_at)}</p>
              </div>
              {/* Its own box: .reference-bell brings a position with it. */}
              <div className="absolute left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)]">
                <DialogPrimitive.Close className="reference-bell rounded-full border border-border bg-card text-foreground" aria-label="Back"><ChevronLeft size={24} /></DialogPrimitive.Close>
              </div>
            </div>
            <div className="px-4 sm:px-6">
              {item.body && <p className="mt-4 whitespace-pre-line">{item.body}</p>}
              <div className="mt-4">{actions}</div>
              {talk}
              <h2 className="mt-4 text-heading">{item.is_own ? 'Where you went' : 'Where they went'}</h2>
              <ol className="mt-1 divide-y divide-border">{item.stops!.map((stop, i) => {
                const category = categoryOf(stop), Icon = CATEGORY_ICONS[category];
                return <li key={i} className="flex items-center gap-3 py-3">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onPlace(stop)}>
                    <span className="relative shrink-0">
                      <VenueThumb venueId={`${item.item_id}:${i}`} type={stop.type} photoUrl={stop.photo_url} checked canFetch={false} className="size-20" fallback={<Icon size={28} className="text-info" />} />
                      <span aria-hidden className="absolute -left-1 -top-1 grid size-6 place-items-center rounded-full bg-accent-highlight text-xs font-bold text-background">{i + 1}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="look-heading block text-subheading">{stop.name}</span>
                      <span className="block text-small text-muted-foreground">{[suburbOf(stop.address), CATEGORY_SHORT[category]].filter(Boolean).join(' · ')}</span>
                      {stop.note && <span className="mt-0.5 block">{stop.note}</span>}
                    </span>
                  </button>
                  {stop.is_mine
                    ? <span className="grid size-11 shrink-0 place-items-center text-success" role="img" aria-label={`${stop.name} is in your venues`}><Check size={20} aria-hidden /></span>
                    : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full bg-info-soft text-info" aria-label={`Save ${stop.name}`} onClick={() => onSave(stop)}><Bookmark size={20} aria-hidden /></button>}
                </li>;
              })}</ol>
              {photos.length > 1 && <><h2 className="mt-4 text-heading">Photos</h2><PostPhotos photos={photos} about={item.title!} /></>}
            </div>
          </div>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
