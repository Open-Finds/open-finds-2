import { useState } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { quokkaArt } from '../lib/looks';
import { GUIDE, type GuidePage } from '../lib/guide';
import { useLook } from './ThemeProvider';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** Top of Settings (founder, 17 Dec): the whole app, one sentence for each thing, page by page. */
export function AppGuide({ onOpenPage }: { onOpenPage: (page: GuidePage) => void }) {
  const { look } = useLook();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="ux-next flow-box mb-6 w-full text-left" onClick={() => setOpen(true)}>
      <img src={quokkaArt(look.id, 'wave')} alt="" width="262" height="360" className="quokka-aside h-14 w-auto" />
      <span className="min-w-0 flex-1"><span className="look-heading block text-label">How the app works</span>
        <span className="block text-small text-muted-foreground">Every page, one sentence at a time</span></span>
      <ChevronRight size={17} aria-hidden />
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>How the app works</DialogTitle>
          <DialogDescription>Tap a page to read about it.</DialogDescription>
        </DialogHeader>
        <div className="divide-y divide-border">{GUIDE.map(({ title, page, lines }) => (
          <details key={title} className="group py-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-label [&::-webkit-details-marker]:hidden">
              {title}<ChevronRight size={17} className="text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
            </summary>
            <dl className="space-y-3 pb-3 pt-1">{lines.map(([name, what]) => (
              <div key={name}><dt className="text-small font-semibold">{name}</dt><dd className="text-small text-muted-foreground">{what}</dd></div>
            ))}</dl>
            {page && <button type="button" className="btn-outline btn-sm mb-3 min-h-11 w-full" aria-label={`Open ${title}`}
              onClick={() => { setOpen(false); onOpenPage(page); }}>Open<ArrowRight size={16} aria-hidden /></button>}
          </details>
        ))}</div>
      </DialogContent>
    </Dialog>
  </>;
}
