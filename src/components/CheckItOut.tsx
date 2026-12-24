import { Smartphone } from 'lucide-react';
import { linkHref } from '../lib/links';
import { cn } from '../lib/utils';

/**
 * The link to a venue's reel, video or page. Every screen uses this one
 * label, whatever the link points to.
 */
export function CheckItOut({
  link,
  variant = 'button',
  className,
}: {
  link: string | null | undefined;
  /** 'pill' for compact cards; 'mini' for two across, with no room for the phone; 'button' for stop cards. */
  variant?: 'button' | 'pill' | 'mini';
  className?: string;
}) {
  const href = linkHref(link);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={cn(
        variant !== 'button'
          ? 'inline-flex min-h-7 items-center gap-1 rounded-full border border-info/40 bg-info-soft px-2.5 text-xs font-medium text-info transition-colors hover:bg-info-soft/70'
          : 'btn-sm inline-flex h-9 items-center justify-center gap-2 rounded-md border border-info/40 bg-info-soft px-3 text-sm text-info transition-colors hover:bg-info-soft/70',
        className,
      )}
    >
      {/* A blue phone, drawn like the app's other icons (founder, 8 Dec). */}
      {variant !== 'mini' && <Smartphone size={variant === 'pill' ? 14 : 16} aria-hidden className="shrink-0 text-info" />} Check it out
    </a>
  );
}
