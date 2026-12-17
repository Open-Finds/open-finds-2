import { useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import { isVideo } from '../lib/postPhotos';

/** One photo or video at a time, whole, with who added it. */
export function PhotoViewer({ photos, start, about, onClose, onRemove }: {
  photos: { id: string; name: string; url: string | null; by?: string; can_remove?: boolean }[]; start: number; about: string; onClose: () => void;
  onRemove?: (id: string) => Promise<void>;
}) {
  const [at, setAt] = useState(start);
  const [removing, setRemoving] = useState(false);
  const index = Math.min(at, photos.length - 1);
  const photo = photos[index];
  if (!photo) return null;
  const step = (by: number) => setAt((index + by + photos.length) % photos.length);
  const video = isVideo(photo.name), what = video ? 'video' : 'photo';
  return <FullPage title={about} onBack={onClose}>
    {photo.url && video ? <video key={photo.id} src={photo.url} controls playsInline aria-label={`Video ${index + 1} of ${photos.length} of ${about}`} className="mt-3 max-h-[62dvh] w-full rounded-lg bg-foreground" />
      : photo.url ? <img src={photo.url} alt={`Photo ${photos.length > 1 ? `${index + 1} of ${photos.length} ` : ''}of ${about}`} className="mt-3 max-h-[62dvh] w-full rounded-lg object-contain" />
      : <p className="mt-6 text-center text-muted-foreground">This {what} didn't load.</p>}
    <div className="mt-3 flex min-h-11 items-center gap-2">
      {photos.length > 1 && <><button type="button" className="grid size-11 place-items-center rounded-full border border-border bg-card" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" className="grid size-11 place-items-center rounded-full border border-border bg-card" aria-label="Next" onClick={() => step(1)}><ChevronRight size={20} aria-hidden /></button></>}
      <p className="min-w-0 flex-1 px-2 text-small text-muted-foreground">{photos.length > 1 && <span className="tabular-nums">{index + 1} of {photos.length}</span>}{photo.by && `${photos.length > 1 ? ' · ' : ''}Added by ${photo.by === 'You' ? 'you' : photo.by}`}</p>
      {onRemove && photo.can_remove && <button type="button" className="grid size-11 place-items-center rounded-full text-destructive-text" aria-label={`Remove this ${what}`} onClick={() => setRemoving(true)}><Trash2 size={19} aria-hidden /></button>}
    </div>
    <ConfirmDialog open={removing} onOpenChange={setRemoving} title={`Remove this ${what}?`} body="It disappears from this memory for everyone." confirm={`Remove ${what}`} onConfirm={async () => { await onRemove?.(photo.id); }} />
  </FullPage>;
}
