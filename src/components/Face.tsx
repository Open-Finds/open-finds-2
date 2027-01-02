import type { CSSProperties } from 'react';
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

/** How much of each face the one before it covers. */
const OVERLAP = 0.3;
type FacesSize = 24 | 28 | 32 | 36;
/**
 * Several people, overlapping: the one way everywhere (founder, 28 Dec 2026). The first is on top, each has a ring in the card's
 * colour, and after `most` comes how many more. They fan out once when they first appear. Only a picture: whatever it is in says
 * the names. Friends show a letter, because their photos are not sent to the app.
 */
export function Faces({ people, size = 32, most = 4, count = true }: { people: { id: string; name: string; me?: boolean }[]; size?: FacesSize; most?: number; /** Off where the number is already written beside them. */ count?: boolean }) {
  const shown = people.slice(0, most), more = people.length - shown.length, step = size * (1 - OVERLAP);
  const look = `border-2 border-card font-bold ${size < 32 ? 'text-xs' : 'text-small'}`;
  const at = (i: number) => ({ width: size, height: size, marginLeft: i ? -size * OVERLAP : 0, zIndex: most + 1 - i, '--faces-from': `${-i * step}px` }) as CSSProperties;
  return <span aria-hidden className="relative isolate inline-flex shrink-0">
    {shown.map((p, i) => <span key={p.id} className="faces-one relative shrink-0 rounded-full" style={at(i)}><Face name={p.me ? 'You' : p.name} className={cn(look, 'size-full')} /></span>)}
    {count && more > 0 && <span className={cn(look, 'faces-one relative grid shrink-0 place-items-center rounded-full bg-muted tabular-nums text-foreground')} style={at(shown.length)}>+{more}</span>}</span>;
}
