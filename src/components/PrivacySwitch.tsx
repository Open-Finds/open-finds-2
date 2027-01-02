import { useEffect, useRef, useState } from 'react';
import { Globe, Lock } from 'lucide-react';
import { cn } from '../lib/utils';

const HINTS_KEY = 'unsaved.privacyHintsShown';
const HINT_LIMIT = 3;
const HINT_MS = 3500;

export const PUBLIC_HINT = 'Now public: anyone with the link can see it and RSVP.';
export const PRIVATE_HINT = 'Now private: only people you invite can see it.';

function hintsShown(): number {
  try { return Number(localStorage.getItem(HINTS_KEY)) || 0; } catch { return 0; }
}

/**
 * Public or private in one tap (founder, 7 Dec). The thumb shows the current
 * state as an icon and a word, so nothing needs explaining up front. After a
 * change a short note says what it means, then fades; the note only appears the
 * first few times on this device so regular hosts aren't nagged.
 */
export function PrivacySwitch({ isPublic, onChange, disabled }: {
  isPublic: boolean; onChange: (isPublic: boolean) => void; disabled?: boolean;
}) {
  const [hint, setHint] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const toggle = () => {
    const next = !isPublic;
    onChange(next);
    const shown = hintsShown();
    if (shown >= HINT_LIMIT) return;
    try { localStorage.setItem(HINTS_KEY, String(shown + 1)); } catch { /* storage off: show anyway */ }
    setHint(next ? PUBLIC_HINT : PRIVATE_HINT);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHint(''), HINT_MS);
  };

  const Icon = isPublic ? Globe : Lock;
  return <div className="relative shrink-0">
    <button type="button" role="switch" aria-checked={!isPublic} aria-label="Private event" disabled={disabled} onClick={toggle}
      className="relative flex h-11 w-[8.5rem] items-center rounded-full border border-border bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
      <span aria-hidden className={cn(
        'absolute inset-y-1 flex w-[5.5rem] items-center justify-center gap-1.5 rounded-full bg-card text-label shadow-1 transition-[left] duration-200 motion-reduce:transition-none',
        // Private is blue, the same blue lock the Calendar shows on private events (founder, 8 Dec).
        isPublic ? 'left-1 text-foreground' : 'left-[calc(100%-5.75rem)] text-info',
      )}>
        <Icon size={16} />{isPublic ? 'Public' : 'Private'}
      </span>
    </button>
    {/* The note floats under the switch so the page doesn't jump, then goes away. */}
    <p role="status" className={cn(
      'pointer-events-none absolute right-0 top-full z-10 mt-2 w-60 rounded-md bg-foreground px-3 py-2 text-small text-background shadow-2 transition-[opacity,visibility] duration-300 motion-reduce:transition-none',
      hint ? 'opacity-100' : 'invisible opacity-0',
    )}>{hint}</p>
  </div>;
}
