import { useState, type ReactNode } from 'react';
import { Crop, X } from 'lucide-react';
import type { Picked } from '../lib/pickedPhotos';
import { CropPage } from './CropPage';

/** What was chosen, before it is sent: tap a photo to crop it, or the cross to leave it out. */
export function PickedPhotos({ picked, disabled, onCrop, onRemove, children }: { picked: Picked[]; disabled?: boolean; onCrop: (one: Picked, crop: Picked['crop']) => Promise<void>; onRemove: (key: number) => void; /** The button for more. */ children?: ReactNode }) {
  const [cropping, setCropping] = useState<Picked | null>(null);
  return <>
    <div className="mt-4 grid grid-cols-3 gap-2">{picked.map((p, i) => { const video = p.blob.type.startsWith('video/'); return <div key={p.key} className="relative aspect-square">
      {video ? <video src={`${p.url}#t=0.1`} muted playsInline preload="metadata" aria-label={`Your video ${i + 1}`} className="size-full rounded-md object-cover" />
        : <button type="button" className="block size-full overflow-hidden rounded-md" disabled={disabled} aria-label={`Crop photo ${i + 1}`} onClick={() => setCropping(p)}><img src={p.url} alt="" className="size-full object-cover" />
          <span aria-hidden className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2 py-1 text-xs font-bold text-info shadow-1"><Crop size={13} />{p.crop ? 'Cropped' : 'Crop'}</span></button>}
      <button type="button" className="absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1" aria-label={`Remove ${video ? 'video' : 'photo'} ${i + 1}`} disabled={disabled} onClick={() => onRemove(p.key)}>
        <span className="grid size-7 place-items-center rounded-full border border-border bg-card text-foreground"><X size={15} aria-hidden /></span></button></div>; })}{children}</div>
    {cropping && <CropPage photo={cropping} onCrop={(crop) => onCrop(cropping, crop)} onBack={() => setCropping(null)} />}
  </>;
}
