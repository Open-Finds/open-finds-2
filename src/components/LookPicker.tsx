import { Check } from 'lucide-react';
import { LOOKS, quokkaArt } from '../lib/looks';
import { cn } from '../lib/utils';
import { useLook } from './ThemeProvider';

/** Settings: the app's theme. One tap changes every page; the layout never changes. */
export function LookPicker() {
  const { look, setLook } = useLook();
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {LOOKS.map(({ id, name, hint, preview }) => {
        const on = id === look.id;
        return (
          <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setLook(id)}
            className={cn('flex min-w-0 flex-col overflow-hidden rounded-md border-2 bg-background text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              on ? 'border-primary' : 'border-border')}>
            <span className="relative block aspect-[8/5] w-full shrink-0 overflow-hidden bg-muted" aria-hidden>
              {preview
                ? <img src={preview} alt="" loading="lazy" className="size-full object-cover" />
                : <span className={cn('flex size-full items-end justify-between px-3', id === 'editorial' && 'bg-card')}>
                  <span className={cn('mb-3 text-heading', id === 'graffiti' ? 'look-sample-graffiti' : 'look-sample-editorial')}>Aa</span>
                  <img src={quokkaArt(id, 'wave')} alt="" loading="lazy" className={id === 'editorial' ? 'h-1/2' : 'h-[88%]'} />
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
