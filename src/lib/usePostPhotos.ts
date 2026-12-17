import { useEffect, useState } from 'react';
import { postPhotoLinks } from './postPhotos';

/** Links to a post's photos, in order: null until they load, and null for one that can't be shown. */
export function usePostPhotos(photos: string[]) {
  const [links, setLinks] = useState<(string | null)[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const names = photos.join();
  useEffect(() => {
    let live = true;
    setFailed(false);
    if (names) postPhotoLinks(names.split(',')).then((urls) => { if (live) setLinks(urls); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [names, attempt]);
  return { links, failed, retry: () => setAttempt((n) => n + 1) };
}
