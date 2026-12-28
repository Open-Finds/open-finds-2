import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

/** A venue's name on its photo and what it is under it, the same in For you, Quick Find and Places (founder, 28 Dec 2026). */
export function VenueWords({ name, line, small, heading: Name = 'span', children }: { name: string; /** "Cafe · Newtown · 1.2 km". */ line: ReactNode; /** Two cards across. */ small?: boolean; heading?: 'span' | 'h2'; /** Anything more, under them. */ children?: ReactNode }) {
  return <><Name className={cn('line-clamp-2 [overflow-wrap:anywhere]', small ? 'text-label' : 'look-heading text-title')}>{name}</Name>
    <span className="block truncate text-small tabular-nums">{line}</span>{children}</>;
}
