import { MessageCircle } from 'lucide-react';
import { mosaic, type Shot } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import { Face } from './Face';
import { Media } from './Media';

const WIDE = { 1: '', 2: 'col-span-2', 3: 'col-span-3' }, HIGH = { 1: '', 2: 'row-span-2' };

/** Photos in different sizes, three across, with what mates said on them. */
export function PhotoMosaic({ shots, link, label, onOpen }: { shots: Shot[]; link: (photo: string) => string | null | undefined; label: string; onOpen: (id: string) => void }) {
  const sizes = mosaic(shots.length);
  return <ul aria-label={label} className="grid auto-rows-[calc((min(100vw,42rem)-2.5rem)/3)] grid-flow-dense grid-cols-3 gap-1">{shots.map((p, i) => {
    const { w, h } = sizes[i], url = link(p.photo), video = isVideo(p.photo);
    // Room for the words only on a wide one.
    const quote = w > 1 && p.said;
    return <li key={p.id} className={`min-w-0 ${WIDE[w]} ${HIGH[h]}`}>
      <button type="button" className="relative block size-full overflow-hidden rounded-sm bg-muted text-left" onClick={() => onOpen(p.id)}
        aria-label={`Open ${video ? 'video' : 'photo'} ${i + 1} of ${shots.length}, added by ${p.is_own ? 'you' : p.by_name}${p.comments ? `, ${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}` : ''}`}>
        {url && <Media name={p.photo} url={url} className="size-full object-cover" />}
        {quote ? <span aria-hidden className="absolute inset-x-2 bottom-2 flex items-end gap-1.5"><Face name={p.said_by!} className="size-7 border border-card text-xs" />
            <span className="line-clamp-2 min-w-0 rounded-lg rounded-bl-sm bg-card px-2.5 py-1.5 text-small leading-tight text-foreground shadow-1">{p.said}</span></span>
          : p.comments > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-foreground"><MessageCircle size={12} />{p.comments}</span>}
      </button></li>;
  })}</ul>;
}
