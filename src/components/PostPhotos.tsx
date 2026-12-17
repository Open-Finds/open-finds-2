import { useEffect, useState } from 'react';
import { postPhotoLinks } from '../lib/postPhotos';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** A post's photos: two across, with the first one wide when there are one or three. Tap one to see all of it. */
export function PostPhotos({ photos, about }: { photos: string[]; about: string }) {
  const [links, setLinks] = useState<(string | null)[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const names = photos.join();
  useEffect(() => {
    let live = true;
    setFailed(false);
    postPhotoLinks(names.split(',')).then((urls) => { if (live) setLinks(urls); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [names, attempt]);

  if (failed) return <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={() => setAttempt((n) => n + 1)}>Photos didn't load. Try again</button>;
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
