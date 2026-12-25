import type { Shot } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import { Media } from './Media';

/** The top of an album: its first photos, the best one largest. Tap one to open it, or the last for all of them (founder, 25 Dec 2026: photos first). */
export function AlbumCollage({ shots, link, onOpen, onAll }: { shots: Shot[]; link: (photo: string) => string | null | undefined; onOpen: (id: string) => void; onAll: () => void }) {
  const n = shots.length, shown = shots.slice(0, n > 5 ? 6 : n > 3 ? n : 3), low = shown.slice(3);
  const tile = (p: Shot, i: number, className = '') => {
    const url = link(p.photo), all = n > shown.length && i === shown.length - 1, what = isVideo(p.photo) ? 'video' : 'photo';
    return <button key={p.id} type="button" className={`relative block size-full min-h-0 overflow-hidden bg-muted outline-offset-[-3px] ${className}`} onClick={() => all ? onAll() : onOpen(p.id)}
      aria-label={all ? `All ${n} photos` : `Open ${what} ${i + 1} of ${n}, added by ${p.is_own ? 'you' : p.by_name}`}>
      {url && <Media name={p.photo} url={url} className="size-full object-cover" />}
      {all && <span aria-hidden className="absolute inset-0 grid place-items-center bg-foreground/75 p-1 text-center font-bold leading-tight text-background dark:bg-background/75 dark:text-foreground">All {n}<br />photos</span>}</button>;
  };
  return <div className={`grid w-full gap-1 ${low.length ? 'h-[min(78vw,22rem)] grid-rows-[2fr_1fr]' : 'h-[min(66vw,20rem)]'}`}>
    <div className={`grid min-h-0 gap-1 ${n > 1 ? 'grid-cols-[2fr_1fr]' : ''} ${n > 2 ? 'grid-rows-2' : ''}`}>{shown.slice(0, 3).map((p, i) => tile(p, i, i === 0 && n > 2 ? 'row-span-2' : ''))}</div>
    {low.length > 0 && <div className="grid min-h-0 auto-cols-fr grid-flow-col gap-1">{low.map((p, i) => tile(p, i + 3))}</div>}
  </div>;
}
