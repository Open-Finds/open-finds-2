import { ALBUM_PLACES_MAX, type MemoryPlace, type MemoryStop } from '../lib/supabase';
import { PlaceChoice } from './PlaceChoice';
import { PlaceSearch } from './PlaceSearch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** Which shop one photo is from: one the album has, or any other. */
export function WhichShop({ open, stops, chosen, none, onChoose, onClose }: { open: boolean; stops: MemoryStop[]; chosen: string | null; /** It can be from none of them. */ none?: string; onChoose: (to: MemoryStop | MemoryPlace | null) => void; onClose: () => void }) {
  return <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Which shop is this?</DialogTitle><DialogDescription>{stops.length ? 'Choose one from the album, or search for it.' : 'Search for it.'}</DialogDescription></DialogHeader>
      {stops.length > 0 && <div className="max-h-[32dvh] overflow-y-auto"><p className="mb-2 text-label">In this album</p><PlaceChoice stops={stops} chosen={chosen} none={none} onChoose={onChoose} /></div>}
      {stops.length < ALBUM_PLACES_MAX && <PlaceSearch chosen={stops} onAdd={onChoose} />}</DialogContent>
  </Dialog>;
}
