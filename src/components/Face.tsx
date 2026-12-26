import { useAuth } from '../context/AuthContext';
import { profilePhotoUrl } from '../lib/profilePhoto';
import { cn } from '../lib/utils';

const COLOURS = ['bg-ai text-ai-foreground', 'bg-info text-info-foreground', 'bg-primary text-primary-foreground', 'bg-success text-background', 'bg-destructive text-destructive-foreground', 'bg-foreground text-background'];
const given = new Map<string, string>();
/** In turn, so mates in one album don't share a colour until there are more than six; kept until the app closes. */
const colourOf = (name: string) => {
  const key = name.trim().toLowerCase();
  if (!given.has(key)) given.set(key, COLOURS[given.size % COLOURS.length]);
  return given.get(key)!;
};

/** A person's first letter in their own colour (shared albums, founder, 25 Dec 2026). "You" is me, by my own name, with my profile picture when I have one. */
export function Face({ name, className }: { name: string; className?: string }) {
  const { displayName, session } = useAuth(), me = name === 'You', real = (me && displayName?.trim()) || name, photo = me && profilePhotoUrl(session?.user);
  return <span aria-hidden className={cn('relative grid size-9 shrink-0 place-items-center rounded-full text-small font-bold', colourOf(real), className)}>{(real.trim().charAt(0) || '?').toUpperCase()}
    {photo && <img key={photo} src={photo} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full rounded-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}</span>;
}

/** Up to four, overlapping, then how many more. */
export function Faces({ people, className }: { people: { id: string; name: string; me?: boolean }[]; className?: string }) {
  const size = cn('size-8 border-2 border-card', className);
  return <span aria-hidden className="flex -space-x-2.5">{people.slice(0, people.length > 4 ? 3 : 4).map((p) => <Face key={p.id} name={p.me ? 'You' : p.name} className={size} />)}
    {people.length > 4 && <span className={cn('grid place-items-center rounded-full bg-muted text-xs font-bold text-foreground', size)}>+{people.length - 3}</span>}</span>;
}
