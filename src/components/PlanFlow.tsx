import { Check, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

/**
 * Pieces of Create plan, which asks one question at a time (founder, 20 and 26 Dec 2026). The quokka asks it, the
 * answers are tiles with no box around them, and an answered question is one line to tap and change.
 */
export function AnswerLine({ label, answer, icon: Icon, onChange }: { /** What was asked. */ label: string; answer: string; icon: LucideIcon; onChange: () => void }) {
  return <button type="button" className="slide-up flex min-h-12 w-full items-center gap-2.5 text-left" onClick={onChange}>
    <Icon size={20} className="shrink-0 text-info" aria-hidden /><span className="min-w-0 flex-1 truncate font-semibold"><span className="sr-only">{label}: </span>{answer}</span>
    <span className="shrink-0 text-small font-semibold text-info">Change</span></button>;
}

/** Side by side on a phone too. */
export const TILES = 'grid grid-cols-2 gap-2';
export const tileLook = (tone: 'blue' | 'purple', on?: boolean) => cn('relative flex min-h-32 min-w-0 flex-col justify-between gap-3 rounded-lg p-3.5 text-left transition-transform active:scale-[.98] motion-reduce:active:scale-100',
  tone === 'blue' ? 'bg-info-soft [&>svg]:text-info' : 'bg-ai-soft [&>svg]:text-ai', on && 'ring-[3px] ring-primary');
/** What is on a tile: an icon, a name and one line under it, and a tick once it is chosen. */
export function TileWords({ icon: Icon, title, hint, on }: { icon: LucideIcon; title: string; hint: string; on?: boolean }) {
  return <><Icon size={26} aria-hidden />
    <span className="min-w-0"><span className="block text-label">{title}</span> <span className="block text-small text-muted-foreground">{hint}</span></span>
    {on && <span aria-hidden className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={15} strokeWidth={3} /></span>}</>;
}
export function ChoiceTile({ tone, on, onClick, ...words }: { tone: 'blue' | 'purple'; icon: LucideIcon; title: string; hint: string; on?: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={!!on} onClick={onClick} className={tileLook(tone, on)}><TileWords {...words} on={on} /></button>;
}
