import type { ReactNode } from 'react';
import { Camera, MapPin } from 'lucide-react';
import { quokkaArt } from '../lib/looks';
import { useLook } from './ThemeProvider';

const frame = 'absolute grid place-items-center rounded-md border-2 border-dashed border-ai bg-card text-ai';

/** Where the first photos of an album will go. `line`: something is written along the bottom, so it stays above that. */
export function PhotosToCome({ line = false }: { line?: boolean }) {
  const { look } = useLook();
  return <span aria-hidden className={`absolute inset-x-0 top-0 block ${line ? 'bottom-12' : 'bottom-0'}`}>
    <span className={`${frame} left-[14%] top-[24%] h-[52%] w-[27%] -rotate-[8deg]`}><Camera size={24} /></span>
    <span className={`${frame} right-[14%] top-[24%] h-[52%] w-[27%] rotate-[8deg]`}><Camera size={24} /></span>
    <img src={quokkaArt(look.id, 'wave')} alt="" className="absolute bottom-0 left-1/2 h-[70%] max-h-36 w-auto -translate-x-1/2" /></span>;
}

/** What a list of saved places will look like. */
export function PlacesToCome() {
  const { look } = useLook();
  return <span aria-hidden className="absolute inset-0 block">
    {[0, 1, 2].map((i) => <span key={i} className="absolute left-4 right-[34%] flex h-14 items-center gap-3 rounded-md bg-card px-2" style={{ top: 16 + i * 64, opacity: 1 - i * 0.2 }}>
      <span className="grid size-10 shrink-0 place-items-center rounded-sm bg-ai-soft text-ai"><MapPin size={20} /></span>
      <span className="grid min-w-0 flex-1 gap-1.5"><span className="h-2.5 w-4/5 rounded-full bg-ai-soft" /><span className="h-2 w-1/2 rounded-full bg-ai-soft" /></span></span>)}
    <img src={quokkaArt(look.id, 'search')} alt="" className="absolute bottom-0 right-3 h-[72%] w-auto max-w-[36%] object-contain object-bottom" /></span>;
}

/** A side of You with nothing on it yet: a picture of what it becomes, and what to do besides the page's circle, if anything (founder, 27 Dec 2026 and 2 Jan 2027). */
export function EmptySide({ picture, title, text, children }: { picture: ReactNode; title: string; text: string; children?: ReactNode }) {
  return <section className="mt-3 text-center">
    <div className="relative h-52 overflow-hidden rounded-lg bg-ai-soft">{picture}</div>
    <h2 className="mt-5 text-heading">{title}</h2>
    <p className="mx-auto mt-1 max-w-sm text-small text-muted-foreground">{text}</p>
    {children && <div className="mx-auto mt-4 grid max-w-sm gap-2">{children}</div>}
  </section>;
}
