import type { RsvpStatus, Stop } from '../lib/supabase';
import { MapPin, Clock, Check, X, Clock3, ChevronLeft, Crown } from 'lucide-react';
import { navigate } from '../lib/router';
import { formatTime } from '../lib/time';
import { CheckItOut } from './CheckItOut';
import { MoreMenu, type MoreAction } from './MoreMenu';

export function BackButton({ to }: { to: string }) {
  return (
    <button
      onClick={() => navigate(to)}
      aria-label="Back"
      className="page-round sticky top-[calc(env(safe-area-inset-top,0px)+1rem)] z-20 mb-6 shadow-1"
    >
      <ChevronLeft size={24} aria-hidden />
    </button>
  );
}

export function StatusBadge({ status }: { status: RsvpStatus }) {
  if (status === 'maybe') return <span className="text-sm font-medium text-muted-foreground">Maybe</span>;
  if (status === 'in') {
    return (
      <span className="inline-flex items-center gap-1 text-success text-sm font-medium">
        <Check size={16} /> In
      </span>
    );
  }
  if (status === 'declined') {
    return (
      <span className="inline-flex items-center gap-1 text-destructive-text text-sm font-medium">
        <X size={16} /> Can't make it
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-warning text-sm font-medium">
      <Clock3 size={16} /> Pending
    </span>
  );
}

export function Timeline({
  stops,
}: {
  stops: Stop[];
}) {
  return (
    <div className="relative">
      {stops.map((stop, i) => (
        <div key={stop.id} className="relative flex gap-4 pb-6 last:pb-0">
          {/* connector line */}
          {i < stops.length - 1 && (
            <div className="absolute left-[19px] top-10 bottom-0 w-px bg-primary/40" />
          )}
          {/* numbered dot */}
          <div className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-border bg-background font-bold text-foreground">
            {i + 1}
          </div>
          {/* stop card */}
          <div className="card flex-1 animate-fade-in">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-heading text-foreground">{stop.name}</h3>
              {stop.time_set !== false && <span className="inline-flex items-center gap-1 text-foreground text-sm font-medium">
                <Clock size={14} /> {formatTime(stop.time)}
              </span>}
            </div>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin size={14} className="text-muted-foreground" /> {stop.address}
            </p>
            <CheckItOut link={stop.vibe_link} className="mt-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Marks the host's own row in an RSVP list. */
export function HostBadge() {
  return (
    <span className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-soft-foreground">
      <Crown size={13} strokeWidth={2.5} className="text-info" aria-hidden="true" /> Host
    </span>
  );
}

type Guest = { id: string; name: string; status: RsvpStatus; decline_reason: string | null; is_host?: boolean };

/** Who is coming, the same wherever it is shown: the name, then the answer at the right. `actions` puts a "…" after it, never on the host. */
export function RsvpList<T extends Guest>({ rsvps, actions }: { rsvps: T[]; actions?: (guest: T) => MoreAction[] }) {
  if (rsvps.length === 0) return <p className="text-small text-muted-foreground">No answers yet.</p>;
  return (
    <ul className="space-y-2">
      {rsvps.map((r) => (
        <li key={r.id} className="flex min-h-14 items-center gap-2 rounded-lg border border-border bg-background px-4 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center font-medium text-foreground">
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{r.name}</span>
              {r.is_host && <HostBadge />}
            </p>
            {r.status === 'declined' && r.decline_reason && <p className="text-small text-muted-foreground [overflow-wrap:anywhere]">"{r.decline_reason}"</p>}
          </div>
          <span className="flex shrink-0 items-center"><StatusBadge status={r.status} /></span>
          {/* The host has none, but keeps its place, so every answer lines up. */}
          {actions && (r.is_host ? <span className="-mr-3 size-11 shrink-0" aria-hidden />
            : <MoreMenu label={`More for ${r.name}`} title={r.name} actions={actions(r)} className="-mr-3" />)}
        </li>
      ))}
    </ul>
  );
}
