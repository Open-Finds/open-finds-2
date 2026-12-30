import { useState, type ReactNode } from 'react';
import { ChevronRight, Globe, Lock } from 'lucide-react';
import { parseLocalDate } from '../lib/time';
import { quokkaArt } from '../lib/looks';
import { tokenColor } from '../lib/eventColors';
import { useLook } from './ThemeProvider';
import { NO_DATE, NO_DATE_LABEL } from '../lib/noDate';

/** "Thu, 10 Dec", with the year when it isn't this one. */
export function eventDay(date: string): string {
  if (date === NO_DATE) return NO_DATE_LABEL;
  const day = parseLocalDate(date);
  return day.toLocaleDateString('en-AU', {
    weekday: 'short', day: 'numeric', month: 'short',
    ...(day.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}),
  });
}

/**
 * The event card on Home and in the Calendar (founder, 10 Dec: one layout for both): the
 * event's photo, or the theme's quokka without one (founder, 23 Dec; a still picture, so several can show); purple date label; name; time and meet-up.
 */
export function EventCard({ icon, badge, tags, title, isPublic, meta, going = [], coverUrl, token = '--primary', onClick, compact = false, hasAction = false }: {
  /** Instead of the photo or the quokka: an unfinished plan's pencil. */
  icon?: ReactNode;
  /** The Calendar's list, where more events fit on a screen (founder, 10 Dec). */
  compact?: boolean;
  /** The page puts a button (⋯) where the arrow is. */
  hasAction?: boolean;
  badge?: string;
  /** Guest, Co-host… beside the date. */
  tags?: ReactNode;
  title: string;
  /** A blue globe (public) or lock (private) after the name (founder, 9-10 Dec); left out, no icon. */
  isPublic?: boolean;
  meta: string;
  /** Names of the people who said yes. */
  going?: string[];
  coverUrl?: string | null;
  /** Its colour in the Calendar (lib/eventColors): the edge, and behind the quokka. */
  token?: string;
  onClick: () => void;
}) {
  // A photo that won't load (removed, no signal) falls back to the icon.
  const [broken, setBroken] = useState<string | null>(null);
  const { look } = useLook();
  const Privacy = isPublic ? Globe : Lock;
  return (
    <button type="button" className={`reference-panel reference-next flow-box${compact ? ' reference-next-compact' : ''}`} style={{ borderLeft: `4px solid ${tokenColor(token)}` }} onClick={onClick}>
      <span className="reference-event-icon overflow-hidden" style={{ background: tokenColor(token, 0.22) }}>
        {icon ? <span className="grid size-full place-items-center text-foreground">{icon}</span> : coverUrl && broken !== coverUrl
          ? <img loading="lazy" src={coverUrl} alt="" className="size-full object-cover" onError={() => setBroken(coverUrl)} />
          : <img src={quokkaArt(look.id, 'wave')} alt="" data-quokka className="size-full object-cover object-top pt-0.5" />}
      </span>
      <span className={`min-w-0 ${hasAction ? 'mr-10' : ''}`}>
        {(badge || tags) && <span className="flex flex-wrap items-center gap-2">{badge && <span className="reference-badge">{badge}</span>}{tags}</span>}
        {/* Long names are cut short to keep room for the icon. */}
        <span className="reference-event-title"><span className="flex items-center gap-2 leading-snug">
          <span className="min-w-0 truncate">{title}</span>
          {isPublic !== undefined && <Privacy size={16} className="shrink-0 text-info" role="img" aria-label={isPublic ? 'Public event' : 'Private event'} />}
        </span></span>
        <span className="reference-event-meta">{meta}{compact && going.length > 0 && ` · ${going.length} going`}</span>
        {!compact && going.length > 0 && <span className="reference-going">
          {going.slice(0, 3).map((name, i) => <span aria-hidden key={i}>{name.trim().charAt(0).toUpperCase()}</span>)}
          <strong>{going.length} going</strong>
        </span>}
      </span>
      {!hasAction && <ChevronRight size={22} aria-hidden />}
    </button>
  );
}
