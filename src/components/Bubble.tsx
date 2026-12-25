import { cn } from '../lib/utils';
import { Face } from './Face';

/** One thing someone said, on a photo: their face, and the words on one line, or two. */
export function Bubble({ by, text, lines = 1, className }: { by: string; text: string; lines?: 1 | 2; className?: string }) {
  return <span className={cn('flex max-w-full items-end gap-1.5', className)}><Face name={by} className="size-7 border-2 border-card text-xs" />
    {/* The words have a box of their own: cut off inside the padding, a third line would peek out under the second. */}
    <span className="min-w-0 rounded-lg rounded-bl-sm bg-card px-2.5 py-1.5 text-small leading-tight text-card-foreground shadow-1"><span className="sr-only">{by}: </span>
      <span data-words className={lines === 1 ? 'block truncate' : 'line-clamp-2 [overflow-wrap:anywhere]'}>{text}</span></span></span>;
}
