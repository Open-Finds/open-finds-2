import { PHOTO_SIZES, type PhotoSize } from '../lib/photoSizes';

/** The six sizes, drawn small, for the chosen photo in All photos. Done stays below them. */
export function PhotoSizePicker({ now, disabled, onPick, onDone }: { /** What the photo shows at. */ now: PhotoSize | null; /** No photo is chosen yet. */ disabled: boolean; onPick: (size: PhotoSize) => void; onDone: () => void }) {
  return <div className="grid gap-3">
    <div role="group" aria-label="Size" className="grid grid-cols-6 gap-1">{PHOTO_SIZES.map(({ id, name, w, h }) => { const on = !disabled && now === id;
      return <button key={id} type="button" disabled={disabled} aria-pressed={on} onClick={() => onPick(id)}
        className={`grid min-h-16 min-w-0 justify-items-center rounded-md bg-muted pb-1.5 pt-1 text-small font-semibold disabled:opacity-50 ${on ? 'ring-[3px] ring-inset ring-primary' : ''}`}>
        <span aria-hidden className="grid h-9 place-items-center"><span className={`block rounded-[3px] ${on ? 'bg-primary' : 'bg-muted-foreground'}`} style={{ width: w * 10, height: h * 10 }} /></span>{name}</button>; })}</div>
    <button type="button" className="btn-primary w-full" onClick={onDone}>Done</button>
  </div>;
}
