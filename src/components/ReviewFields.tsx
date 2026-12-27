import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, Star, X } from 'lucide-react';
import { smallerPhoto } from '../lib/postPhotos';

const WORDS = ['', 'Skip it', 'Not great', 'Good', 'Really good', 'Must go'];

/** Five stars to tap, and what they mean. In every review form. */
export function StarPicker({ value, disabled, onPick }: { value: number; disabled?: boolean; onPick: (stars: number) => void }) {
  return <div className="flex flex-wrap items-center gap-x-3"><div role="radiogroup" aria-label="Rating" className="-ml-2 flex">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} out of 5`} disabled={disabled} onClick={() => onPick(n)}
    className={`grid size-12 place-items-center rounded-full ${n <= value ? 'text-primary' : 'text-muted-foreground'}`}><Star size={30} fill={n <= value ? 'currentColor' : 'none'} aria-hidden /></button>)}</div>
    <span className="text-small font-semibold text-primary-text">{WORDS[value]}</span></div>;
}

/** Stars to look at. */
export function StarsShown({ value }: { value: number }) {
  return <span role="img" aria-label={`${value} out of 5`} className="inline-flex text-primary">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={15} aria-hidden fill={n <= value ? 'currentColor' : 'none'} />)}</span>;
}

/** `blob` is missing for one the review already had. */
export type FormPhoto = { key: string; url: string | null; blob?: Blob };

/** A review's photos: made smaller on the phone, a cross to leave one out, and a square to add more. */
export function PhotoFields({ photos, max, disabled, onChange, onBusy, onProblem }: {
  photos: FormPhoto[]; max: number; disabled?: boolean; onChange: (change: (now: FormPhoto[]) => FormPhoto[]) => void; onBusy: (busy: boolean) => void; onProblem: (text: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  // The previews live in memory until the form closes.
  const previews = useRef<string[]>([]);
  useEffect(() => { const urls = previews; return () => urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);
  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []), room = max - photos.length;
    e.target.value = '';
    setAdding(true); onBusy(true); onProblem(files.length > room ? `A review holds up to ${max} photos.` : '');
    for (const file of files.slice(0, room)) {
      try {
        const blob = await smallerPhoto(file), url = URL.createObjectURL(blob);
        previews.current.push(url);
        onChange((now) => [...now, { key: url, url, blob }]);
      } catch (problem) { onProblem((problem as Error).message); }
    }
    setAdding(false); onBusy(false);
  };
  return <div className="grid grid-cols-4 gap-2">
    {photos.map(({ key, url }, i) => <div key={key} className="relative aspect-square">{url ? <img src={url} alt={`Your photo ${i + 1}`} className="size-full rounded-md object-cover" /> : <span className="block size-full rounded-md bg-muted" />}
      <button type="button" className="absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1" aria-label={`Remove photo ${i + 1}`} disabled={disabled} onClick={() => onChange((now) => now.filter((p) => p.key !== key))}>
        <span className="grid size-6 place-items-center rounded-full border border-border bg-card text-foreground"><X size={14} aria-hidden /></span></button></div>)}
    {photos.length < max && <label className={`grid min-h-11 cursor-pointer place-content-center justify-items-center gap-1 rounded-md border-2 border-dashed border-input text-info focus-within:ring-2 focus-within:ring-ring ${photos.length ? 'aspect-square' : 'col-span-4 py-5'}`}>
      {adding ? <Loader2 size={24} className="animate-spin" aria-hidden /> : <ImagePlus size={26} aria-hidden />}
      {!photos.length && <span aria-hidden className="font-semibold">Add photos</span>}
      <input type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" disabled={disabled || adding} onChange={(e) => void add(e)} /></label>}
  </div>;
}
