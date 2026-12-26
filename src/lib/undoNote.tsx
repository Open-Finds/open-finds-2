import { useCallback, useEffect, useState } from 'react';
import { SwipeAway } from '../components/SwipeAway';

const SHOWN = 6000;
/** What just happened, with Undo, for a few seconds or until it is swiped away. `node` goes in FullPage's `note`. */
export function useUndoNote() {
  const [note, setNote] = useState<{ text: string; undo?: () => void } | null>(null);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(null), SHOWN); return () => window.clearTimeout(t); }, [note]);
  const say = useCallback((text: string, undo?: () => void) => setNote({ text, undo }), []);
  const clear = useCallback(() => setNote(null), []);
  const node = note && <SwipeAway of={note} className="flex min-h-12 items-center gap-2 rounded-md bg-foreground py-1 pl-4 pr-1 text-small font-semibold text-background shadow-3">
    <span role="status" className="min-w-0 flex-1 [overflow-wrap:anywhere]">{note.text}</span>
    {note.undo && <button type="button" className="min-h-11 shrink-0 rounded-md px-4 font-bold underline underline-offset-4" onClick={() => { note.undo!(); setNote(null); }}>Undo</button>}</SwipeAway>;
  return { node, say, clear };
}
