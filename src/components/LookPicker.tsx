import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { LOOKS, quokkaArt } from '../lib/looks';
import { cn } from '../lib/utils';
import { useLook } from './ThemeProvider';

/**
 * Settings: the app's theme. One tap changes every page; the layout never changes.
 * One line that scrolls sideways (founder, 16 Dec); a cut-off card at the edge shows there is more.
 */
export function LookPicker() {
  const { look, setLook } = useLook();
  const row = useRef<HTMLDivElement>(null);
  // Opens with the chosen theme in view.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (row.current && chosen) row.current.scrollLeft = chosen.offsetLeft - (row.current.clientWidth - chosen.offsetWidth) / 2;
  }, []);
  return (
    <div ref={row} role="radiogroup" aria-label="Theme" className="relative -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-3 pt-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0">
      {LOOKS.map(({ id, name, hint, preview }) => {
        const on = id === look.id;
        return (
          <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setLook(id)}
            className={cn('flex w-36 shrink-0 snap-start sm:w-auto flex-col overflow-hidden rounded-md border-2 bg-background text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              on ? 'border-primary' : 'border-border')}>
            <span className="relative block aspect-[8/5] w-full shrink-0 overflow-hidden bg-muted" aria-hidden>
              {preview
                ? <img src={preview} alt="" className="size-full object-cover" />
                : <span className="flex size-full items-end justify-between px-3">
                  <span className={id === 'simple' ? 'mb-3 text-[1.375rem] font-extrabold' : 'look-sample-graffiti mb-3 text-heading'}>Aa</span>
                  <img src={quokkaArt(id, 'wave')} alt="" className="h-[88%]" />
                </span>}
              {on && <span className="absolute left-2 top-2 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={15} /></span>}
            </span>
            <span className="block p-2.5">
              <span className="block text-label">{name}</span>
              <span className="mt-0.5 block text-small text-muted-foreground">{hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
