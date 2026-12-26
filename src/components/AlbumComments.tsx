import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Shot } from '../lib/albums';
import { Media } from './Media';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** What was said on each photo, and on the album as a whole, in one window. */
export function AlbumComments({ shots, link, talk, onOpen, onClose }: { shots: Shot[]; link: (photo: string) => string | null | undefined; talk: ReactNode; onOpen: (id: string) => void; onClose: () => void }) {
  const said = shots.filter((p) => p.comments > 0);
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-md">
    <DialogHeader><DialogTitle>Comments</DialogTitle><DialogDescription>{said.length ? 'Tap a photo to answer.' : 'Nothing on the photos yet. Open one to say something.'}</DialogDescription></DialogHeader>
    {said.length > 0 && <ul aria-label="On the photos" className="max-h-[38dvh] overflow-y-auto overscroll-contain">{said.map((p) => { const url = link(p.photo); return <li key={p.id} className="border-b border-border last:border-0"><button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => onOpen(p.id)}>
      <span className="relative block size-12 shrink-0 overflow-hidden rounded-md bg-muted">{url && <Media name={p.photo} url={url} className="size-full object-cover" />}</span>
      <span className="min-w-0 flex-1">{p.said && <span className="line-clamp-2 [overflow-wrap:anywhere]"><strong>{p.said_by}:</strong> {p.said}</span>}<span className="block text-small text-muted-foreground">{p.comments} {p.comments === 1 ? 'comment' : 'comments'}</span></span>
      <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden /></button></li>; })}</ul>}
    <section aria-label="On the whole album"><h2 className="look-heading text-subheading">On the whole album</h2>{talk}</section>
  </DialogContent></Dialog>;
}
