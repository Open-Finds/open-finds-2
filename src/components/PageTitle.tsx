import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

/**
 * Every page's heading: graffiti lettering with the orange two-stroke underline
 * (founder, 10 Dec). Home keeps its own greeting. `truncate` keeps a long name on one line.
 */
export function PageTitle({ children, className, truncate = false }: { children: ReactNode; className?: string; truncate?: boolean }) {
  return <h1 className={cn('page-title text-title text-foreground', truncate && 'min-w-0', className)}>
    <span className={cn('reference-stroke', truncate && 'inline-block max-w-full')}>
      {truncate ? <span className="block truncate">{children}</span> : children}
    </span>
  </h1>;
}
