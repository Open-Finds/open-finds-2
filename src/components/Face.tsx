import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';

const COLOURS = ['bg-ai text-ai-foreground', 'bg-info text-info-foreground', 'bg-primary text-primary-foreground', 'bg-success text-background', 'bg-destructive text-destructive-foreground', 'bg-foreground text-background'];
const given = new Map<string, string>();
/** In turn, so mates in one album don't share a colour until there are more than six; kept until the app closes. */
const colourOf = (name: string) => {
  const key = name.trim().toLowerCase();
  if (!given.has(key)) given.set(key, COLOURS[given.size % COLOURS.length]);
  return given.get(key)!;
};

/** A person's first letter in their own colour (shared albums, founder, 25 Dec 2026). "You" is me, by my own name. */
export function Face({ name, className }: { name: string; className?: string }) {
  const { displayName } = useAuth(), real = (name === 'You' && displayName?.trim()) || name;
  return <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-full text-small font-bold', colourOf(real), className)}>{(real.trim().charAt(0) || '?').toUpperCase()}</span>;
}

/** Up to four, overlapping, then how many more. */
export function Faces({ people, className }: { people: { id: string; name: string; me?: boolean }[]; className?: string }) {
  const size = cn('size-8 border-2 border-card', className);
  return <span aria-hidden className="flex -space-x-2.5">{people.slice(0, people.length > 4 ? 3 : 4).map((p) => <Face key={p.id} name={p.me ? 'You' : p.name} className={size} />)}
    {people.length > 4 && <span className={cn('grid place-items-center rounded-full bg-muted text-xs font-bold text-foreground', size)}>+{people.length - 3}</span>}</span>;
}
