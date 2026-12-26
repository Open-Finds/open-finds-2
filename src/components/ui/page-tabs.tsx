import { useEffect, useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

/** The words a keyboard just used: the other side may draw its own copy of them, and the focus goes there. */
let byKeyboard: string | null = null;

/**
 * The sides of one page, as small words at its top left (founder, 27 Dec 2026): Discover and You. They stand where the page's
 * title would. For choosing a setting (a size, an order, light or dark), use SegmentedControl instead.
 */
export function PageTabs<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (value: T) => void; label: string; options: { value: T; label: string; /** Something here has not been seen: an orange dot. */ fresh?: boolean }[];
}) {
  const chosen = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (byKeyboard !== label) return; byKeyboard = null; chosen.current?.focus({ preventScroll: true }); }, [label, value]);
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault(); byKeyboard = label;
    onChange(options[(options.findIndex((o) => o.value === value) + step + options.length) % options.length].value);
  };
  return <div role="tablist" aria-label={label} onKeyDown={move} className="-ml-2 flex min-w-0 items-center">
    {options.map((o) => {
      const on = o.value === value;
      return <button key={o.value} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} ref={on ? chosen : undefined} onClick={(e) => { if (on) return; if (!e.detail) byKeyboard = label; onChange(o.value); }}
        className={cn('page-tab relative flex min-h-11 items-center whitespace-nowrap rounded-sm px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
        {o.label}{o.fresh && <><span aria-hidden className="absolute right-0 top-2 size-2 rounded-full bg-primary" /><span className="sr-only">, something new</span></>}
        {on && <span aria-hidden className="absolute inset-x-2 bottom-1 h-[3px] rounded-full bg-primary" />}
      </button>;
    })}
  </div>;
}
