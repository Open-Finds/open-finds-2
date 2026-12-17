import { useState } from 'react';
import { usePostPhotos } from '../lib/usePostPhotos';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** A post's photos: two across, with the first one wide when there are one or three. Tap one to see all of it. */
export function PostPhotos({ photos, about }: { photos: string[]; about: string }) {
  const { links, failed, retry } = usePostPhotos(photos);
  const [open, setOpen] = useState<number | null>(null);

  if (failed) return <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>;
  const label = (i: number) => `Photo ${photos.length > 1 ? `${i + 1} of ${photos.length} ` : ''}of ${about}`;
  return <>
    <div className={`mt-3 grid gap-2 ${photos.length > 1 ? 'grid-cols-2' : ''}`}>
      {photos.map((name, i) => {
        const url = links?.[i];
        const shape = `block w-full overflow-hidden rounded-md bg-muted ${photos.length === 1 ? 'aspect-[4/3]' : photos.length === 3 && i === 0 ? 'col-span-2 aspect-[2/1]' : 'aspect-square'}`;
        return url ? <button key={name} type="button" className={shape} aria-label={`Open ${label(i).toLowerCase()}`} onClick={() => setOpen(i)}>
          <img src={url} alt="" loading="lazy" className="size-full object-cover" />
        </button> : <div key={name} className={shape} aria-hidden />;
      })}
    </div>
    {open !== null && links?.[open] && <Dialog open onOpenChange={(o) => { if (!o) setOpen(null); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader><DialogTitle className="pr-8">{about}</DialogTitle><DialogDescription className="sr-only">{label(open)}</DialogDescription></DialogHeader>
        <img src={links[open]!} alt={label(open)} className="max-h-[70dvh] w-full rounded-md object-contain" />
      </DialogContent>
    </Dialog>}
  </>;
}
