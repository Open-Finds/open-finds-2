import { useRef, useState, type KeyboardEvent } from 'react';
import { ChevronsRight, Trash2 } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import { Media, VideoPlayer } from './Media';
import { PostComments } from './PostComments';
import { isVideo } from '../lib/postPhotos';

/** Kept the same between renders: a new one each time would load the comments again and again. */
const ignore = () => {};

type Shown = { id: string; name: string; url: string | null; by?: string; can_remove?: boolean };

/**
 * One photo or video at a time, whole, with who added it. Swipe to the next (founder, 18 Dec: no Next and Previous
 * buttons): the next one peeks in at the side, and dots and "Swipe for more" show there are more.
 * With `comments`, each photo of a memory has its own comments under it.
 */
export function PhotoViewer({ photos, start, about, onClose, onRemove, comments }: {
  photos: Shown[]; start: number; about: string; onClose: () => void;
  onRemove?: (id: string) => Promise<void>;
  comments?: { postId: string; seenBy: string };
}) {
  const strip = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState(start);
  const [swiped, setSwiped] = useState(false);
  const [removing, setRemoving] = useState(false);
  const index = Math.min(at, photos.length - 1);
  const photo = photos[index];

  const slides = () => Array.from(strip.current?.children ?? []) as HTMLElement[];
  const go = (to: number, smooth = true) => {
    const el = strip.current, slide = slides()[to];
    if (!el || !slide) return;
    const left = slide.offsetLeft - (slides()[0]?.offsetLeft ?? 0);
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' }); else el.scrollLeft = left;
    setAt(to);
  };
  // Opens on the photo that was tapped. When the row itself appears: the page draws it a moment after this component,
  // so an effect here found nothing to move and every photo opened on the first one. Again a frame later: until then the browser may not know how wide it is.
  const [attach] = useState(() => (el: HTMLDivElement | null) => { strip.current = el; if (el) { const to = Math.min(start, photos.length - 1); go(to, false); requestAnimationFrame(() => go(to, false)); } });

  const onScroll = () => {
    const el = strip.current, all = slides();
    if (!el || !all.length) return;
    const first = all[0].offsetLeft;
    let near = 0;
    all.forEach((s, i) => { if (Math.abs(s.offsetLeft - first - el.scrollLeft) < Math.abs(all[near].offsetLeft - first - el.scrollLeft)) near = i; });
    if (near !== index) { setAt(near); setSwiped(true); }
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' && index < photos.length - 1) { e.preventDefault(); go(index + 1); setSwiped(true); }
    if (e.key === 'ArrowLeft' && index > 0) { e.preventDefault(); go(index - 1); }
  };

  if (!photo) return null;
  const video = isVideo(photo.name), what = video ? 'video' : 'photo', many = photos.length > 1;
  return <FullPage title={about} onBack={onClose}>
    <div ref={attach} tabIndex={0} role="region" aria-roledescription="carousel" aria-label={many ? `Photos and videos of ${about}. Swipe or use the arrow keys for more.` : `Photo of ${about}`}
      onScroll={onScroll} onKeyDown={keys}
      className="-mx-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring sm:-mx-6 sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
      {photos.map((p, i) => <div key={p.id} className={`grid shrink-0 snap-start place-items-center overflow-hidden rounded-lg bg-muted ${many ? 'w-[86%]' : 'w-full'}`} aria-hidden={i !== index || undefined}>
        {p.url && isVideo(p.name) ? (i === index ? <VideoPlayer key={p.id} name={p.name} url={p.url} label={`Video ${i + 1} of ${photos.length} of ${about}`} className="max-h-[56dvh] w-full object-contain" />
            : <span className="relative grid w-full"><Media name={p.name} url={p.url} className="max-h-[56dvh] w-full object-contain" /></span>)
          : p.url ? <img src={p.url} alt={`Photo ${many ? `${i + 1} of ${photos.length} ` : ''}of ${about}`} className="max-h-[56dvh] w-full object-contain" />
          : <p className="p-6 text-center text-muted-foreground">This {isVideo(p.name) ? 'video' : 'photo'} didn't load.</p>}
      </div>)}
    </div>
    {many && <div className="mt-3 flex flex-col items-center gap-1" aria-hidden>
      <span className="flex max-w-full flex-wrap justify-center gap-1.5">{photos.map((p, i) => <span key={p.id} className={`h-2 rounded-full ${i === index ? 'w-5 bg-primary' : 'w-2 bg-border'}`} />)}</span>
      {!swiped && index < photos.length - 1 && <span className="inline-flex items-center gap-1 text-small text-muted-foreground">Swipe for more<ChevronsRight size={16} /></span>}
    </div>}
    <div className="mt-2 flex min-h-11 items-center gap-2">
      <p className="min-w-0 flex-1 text-small text-muted-foreground" aria-live="polite">{many && <span className="tabular-nums">{index + 1} of {photos.length}</span>}{photo.by && `${many ? ' · ' : ''}Added by ${photo.by === 'You' ? 'you' : photo.by}`}</p>
      {onRemove && photo.can_remove && <button type="button" className="grid size-11 place-items-center rounded-full text-destructive-text" aria-label={`Remove this ${what}`} onClick={() => setRemoving(true)}><Trash2 size={19} aria-hidden /></button>}
    </div>
    {comments && <div className="mt-2"><h2 className="text-subheading">Comments on this {what}</h2>
      <PostComments key={photo.id} postId={comments.postId} photoId={photo.id} label={`Comments on this ${what}`} seenBy={comments.seenBy} onCount={ignore} /></div>}
    <ConfirmDialog open={removing} onOpenChange={setRemoving} title={`Remove this ${what}?`} body="It disappears from this memory for everyone." confirm={`Remove ${what}`} onConfirm={async () => { await onRemove?.(photo.id); }} />
  </FullPage>;
}
