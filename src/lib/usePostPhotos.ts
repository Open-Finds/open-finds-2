import { useEffect, useState } from 'react';
import { postPhotoLinks } from './postPhotos';

/** Links to photos, in order: null until any load, and null for one that can't be shown. */
export function usePostPhotos(photos: string[], bucket?: string) {
  // By name, so adding or removing a photo never shows one in another's place.
  const [known, setKnown] = useState<Record<string, string | null> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const names = photos.join();
  useEffect(() => {
    let live = true;
    setFailed(false);
    const asked = names ? names.split(',') : [];
    if (asked.length) (bucket ? postPhotoLinks(asked, bucket) : postPhotoLinks(asked)).then((urls) => { if (live) setKnown((now) => ({ ...now, ...Object.fromEntries(asked.map((name, i) => [name, urls[i] ?? null])) })); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [names, attempt, bucket]);
  return { links: known && photos.map((name) => known[name] ?? null), failed, retry: () => setAttempt((n) => n + 1) };
}
