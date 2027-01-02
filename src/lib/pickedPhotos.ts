import { useCallback, useEffect, useRef, useState } from 'react';
import type { Crop } from './crop';
import { takenAt } from './photoTime';
import { readyMedia, smallerPhoto } from './postPhotos';

export type Picked = { key: number; file: File; blob: Blob; url: string; taken: string | null; crop?: Crop & { shape: string } };

/** Photos and videos just chosen, made ready to send, before anything is sent. A photo can be cropped, and again from the original. */
export function usePickedPhotos(most: number) {
  const [picked, setPicked] = useState<Picked[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const next = useRef(0), urls = useRef<string[]>([]), live = useRef(true);
  // The previews live in memory until the page closes.
  useEffect(() => { live.current = true; const all = urls; return () => { live.current = false; all.current.forEach((url) => URL.revokeObjectURL(url)); all.current = []; }; }, []);
  const preview = (blob: Blob) => { const url = URL.createObjectURL(blob); urls.current.push(url); return url; };
  const add = useCallback(async (files: File[], room: number, tooMany: string) => {
    if (!files.length) return;
    setAdding(true); setError(files.length > room ? tooMany : '');
    // One at a time: several big photos at once can be too much for a phone.
    for (const file of files.slice(0, Math.min(room, most))) {
      try {
        const blob = await readyMedia(file), taken = await takenAt(file);
        if (!live.current) return;
        const one = { key: next.current++, file, blob, url: preview(blob), taken };
        setPicked((now) => [...now, one]);
      } catch (problem) { if (live.current) setError((problem as Error).message); }
    }
    if (live.current) setAdding(false);
  }, [most]);
  const crop = useCallback(async (one: Picked, part: Picked['crop']) => {
    const blob = await smallerPhoto(one.file, part);
    if (live.current) { const url = preview(blob); setPicked((now) => now.map((p) => p.key === one.key ? { ...p, blob, url, crop: part } : p)); }
  }, []);
  const remove = useCallback((key: number) => setPicked((now) => now.filter((p) => p.key !== key)), []);
  return { picked, adding, error, setError, add, crop, remove };
}
