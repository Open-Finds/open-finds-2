import { useCallback, useEffect, useState } from 'react';
import { DrawnTick } from '../components/DrawnTick';
import { SwipeAway } from '../components/SwipeAway';

const SHOWN = 6000;
/** What just happened, with Undo (`worked`: with a tick that draws itself, for something finished), for a few seconds or until it is swiped away. `node` goes in FullPage's `note`; `floating` is the same over any other page, above the menu. */
export function useUndoNote() {
  const [note, setNote] = useState<{ text: string; undo?: () => void; worked?: boolean } | null>(null);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(null), SHOWN); return () => window.clearTimeout(t); }, [note]);
  const say = useCallback((text: string, undo?: () => void, worked?: boolean) => setNote({ text, undo, worked }), []);
  const clear = useCallback(() => setNote(null), []);
  const node = note && <SwipeAway of={note} className="flex min-h-12 items-center gap-2 rounded-md bg-foreground py-1 pl-4 pr-1 text-small font-semibold text-background shadow-3">
    {note.worked && <DrawnTick />}<span role="status" className="min-w-0 flex-1 [overflow-wrap:anywhere]">{note.text}</span>
    {note.undo && <button type="button" className="min-h-11 shrink-0 rounded-md px-4 font-bold underline underline-offset-4" onClick={() => { note.undo!(); setNote(null); }}>Undo</button>}</SwipeAway>;
  const floating = (bottom = 'bottom-[calc(7.5rem+env(safe-area-inset-bottom,0px))]') => node && <div className={`fixed inset-x-4 z-40 mx-auto max-w-xl ${bottom}`}>{node}</div>;
  return { node, floating, say, clear };
}
