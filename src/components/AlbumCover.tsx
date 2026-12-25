import { Crown } from 'lucide-react';
import { nth, TIER_LOOK, type CoverShop } from '../lib/ranking';
import type { RankView } from './RankBoard';
import { Face } from './Face';
import { ShopPicture } from './ShopPicture';

export type CoverTile = CoverShop & { name: string; picture: string | null };
/**
 * The top of a ranked album: three shops, the best one largest. S to D shows letters; 1, 2, 3 shows a blue crown, and with
 * everyone side by side each person's number 1 has their face (founder, 25 Dec 2026).
 */
export function AlbumCover({ shops, view, onOpen }: { shops: CoverTile[]; view: RankView; onOpen: (id: string) => void }) {
  const n = shops.length;
  return <div role="group" aria-label="The best shops" className={`grid h-[min(78vw,22rem)] w-full gap-1 ${n > 1 ? 'grid-cols-[2fr_1fr]' : ''} ${n > 2 ? 'grid-rows-2' : ''}`}>
    {shops.map(({ id, name, picture, spot, tier, by }, i) => {
      const whose = by.map((p) => p.me ? 'you' : p.name).join(' and '), place = view === 'tiers' ? `In ${tier}` : nth(spot + 1);
      return <button key={id} type="button" aria-label={`${place}${whose ? ` for ${whose}` : ''}: ${name}`} onClick={() => onOpen(id)}
        className={`relative block size-full min-h-0 overflow-hidden bg-muted outline-offset-[-3px] ${i === 0 && n > 2 ? 'row-span-2' : ''}`}>
        <ShopPicture url={picture} className="size-full rounded-none" />
        <span aria-hidden className="absolute bottom-2 left-2 flex items-center gap-1.5">
          {view === 'tiers' ? <span className={`look-heading grid place-items-center rounded-md shadow-1 ${TIER_LOOK[tier]} ${i ? 'size-9 text-heading' : 'size-12 text-title'}`}>{tier}</span>
            : <span className={`look-heading inline-flex items-center gap-1.5 rounded-full bg-card text-card-foreground shadow-1 ${i ? 'px-2.5 py-1 text-body' : 'px-3.5 py-1.5 text-heading'}`}>{spot === 0 && <Crown size={i ? 18 : 22} strokeWidth={2.5} className="text-info" />}
              {by.length > 0 ? <span className="flex -space-x-2">{by.slice(0, 3).map((p) => <Face key={p.id} name={p.me ? 'You' : p.name} className="size-6 border-2 border-card text-xs" />)}</span> : nth(spot + 1)}</span>}
        </span></button>;
    })}
  </div>;
}
