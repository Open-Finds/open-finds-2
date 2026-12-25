import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Shot } from '../lib/albums';
import { FullPage } from './FullPage';
import { Media } from './Media';

/** What was said on each photo, and on the album as a whole. */
export function AlbumCommentsPage({ shots, link, talk, onOpen, onBack }: { shots: Shot[]; link: (photo: string) => string | null | undefined; talk: ReactNode; onOpen: (id: string) => void; onBack: () => void }) {
  const said = shots.filter((p) => p.comments > 0);
  return <FullPage title="Comments" onBack={onBack}>
    {said.length ? <ul aria-label="On the photos" className="mt-2">{said.map((p) => { const url = link(p.photo); return <li key={p.id} className="border-b border-border"><button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => onOpen(p.id)}>
      <span className="relative block size-16 shrink-0 overflow-hidden rounded-md bg-muted">{url && <Media name={p.photo} url={url} className="size-full object-cover" />}</span>
      <span className="min-w-0 flex-1">{p.said && <span className="line-clamp-2"><strong>{p.said_by}:</strong> {p.said}</span>}<span className="block text-small text-muted-foreground">{p.comments} {p.comments === 1 ? 'comment' : 'comments'}</span></span>
      <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden /></button></li>; })}</ul>
      : <p className="mt-4 text-small text-muted-foreground">Nothing on the photos yet. Open one to say something.</p>}
    <section aria-label="On the whole album" className="mt-6"><h2 className="look-heading text-heading">On the whole album</h2>{talk}</section>
  </FullPage>;
}
