import type { Shot } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import { Media } from './Media';

/** The top of an album without a ranking: its first three photos, the best one largest (founder, 25 Dec 2026). */
export function AlbumCollage({ shots, link, onOpen }: { shots: Shot[]; link: (photo: string) => string | null | undefined; onOpen: (id: string) => void }) {
  const n = shots.length;
  return <div role="group" aria-label="Cover" className={`grid h-[min(78vw,22rem)] w-full gap-1 ${n > 1 ? 'grid-cols-[2fr_1fr]' : ''} ${n > 2 ? 'grid-rows-2' : ''}`}>{shots.slice(0, 3).map((p, i) => {
    const url = link(p.photo);
    return <button key={p.id} type="button" className={`relative block size-full min-h-0 overflow-hidden bg-muted outline-offset-[-3px] ${i === 0 && n > 2 ? 'row-span-2' : ''}`} onClick={() => onOpen(p.id)}
      aria-label={`Open cover ${isVideo(p.photo) ? 'video' : 'photo'} ${i + 1}, added by ${p.is_own ? 'you' : p.by_name}`}>{url && <Media name={p.photo} url={url} className="size-full object-cover" />}</button>;
  })}</div>;
}
