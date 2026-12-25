import { Crown } from 'lucide-react';
import { ShopPicture } from './ShopPicture';

const PLACES = ['1st', '2nd', '3rd'];

/** The top of a ranked album: its three best shops, the winner largest and with the blue crown (founder, 25 Dec 2026). */
export function AlbumPodium({ shops, onOpen }: { shops: { id: string; name: string; picture: string | null }[]; onOpen: (id: string) => void }) {
  const n = shops.length;
  return <div role="group" aria-label="The best shops" className={`grid h-[min(78vw,22rem)] w-full gap-1 ${n > 1 ? 'grid-cols-[2fr_1fr]' : ''} ${n > 2 ? 'grid-rows-2' : ''}`}>
    {shops.map((s, i) => <button key={s.id} type="button" aria-label={`${PLACES[i]}: ${s.name}`} onClick={() => onOpen(s.id)}
      className={`relative block size-full min-h-0 overflow-hidden bg-muted outline-offset-[-3px] ${i === 0 && n > 2 ? 'row-span-2' : ''}`}>
      <ShopPicture url={s.picture} className="size-full rounded-none" />
      <span aria-hidden className={`look-heading absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-card text-card-foreground shadow-1 ${i === 0 ? 'px-3.5 py-1.5 text-heading' : 'px-2.5 py-1 text-body'}`}>
        {i === 0 && <Crown size={22} strokeWidth={2.5} className="text-info" />}{PLACES[i]}</span></button>)}
  </div>;
}
