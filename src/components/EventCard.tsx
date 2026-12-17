import { useState, type ReactNode } from 'react';
import { ChevronRight, Globe, Lock, Utensils, type LucideIcon } from 'lucide-react';
import { parseLocalDate } from '../lib/time';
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
 * event's photo, or the orange icon without one; purple date label; name; time and meet-up.
 */
export function EventCard({ badge, tags, title, isPublic, meta, going = [], coverUrl, icon: Icon = Utensils, onClick, compact = false, hasAction = false }: {
  /** The Calendar's list, where more events fit on a screen (founder, 10 Dec). */
  compact?: boolean;
  /** Compact cards: leave room for a button (the bin) beside the arrow. */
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
  icon?: LucideIcon;
  onClick: () => void;
}) {
  // A photo that won't load (removed, no signal) falls back to the icon.
  const [broken, setBroken] = useState<string | null>(null);
  const Privacy = isPublic ? Globe : Lock;
  return (
    <button type="button" className={`reference-panel reference-next flow-box${compact ? ' reference-next-compact' : ''}`} onClick={onClick}>
      <span className="reference-event-icon overflow-hidden">
        {coverUrl && broken !== coverUrl
          ? <img src={coverUrl} alt="" className="size-full object-cover" onError={() => setBroken(coverUrl)} />
          : <Icon size={compact ? 22 : 28} aria-hidden />}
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
      <ChevronRight size={22} aria-hidden />
    </button>
  );
}
