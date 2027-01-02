import { planDays } from './planDays';
import type { Plan } from './supabase';
import type { Labels } from './sharedCalendar';

/**
 * Colour coding in the Calendar (founder, 23 Dec 2026). An event's colour is automatic, from what it is to you, until you
 * pick one of your own. Yours is only for you: the event_colors table, one row per person and event.
 * The colours themselves are tokens in theme.css, so they suit light and dark.
 */
export type EventKind = 'host' | 'guest' | 'trip' | 'birthday';
export const EVENT_COLORS = ['pink', 'red', 'yellow', 'green', 'navy', 'sky', 'brown', 'grey'] as const;
export type EventColor = (typeof EVENT_COLORS)[number];

/** What the filter calls each kind, and the token its events wear. */
const KINDS: Record<EventKind, { label: string; token: string }> = {
  host: { label: 'Hosting', token: '--primary' },
  guest: { label: 'Invited', token: '--ai' },
  trip: { label: 'Trips', token: '--info' },
  birthday: { label: 'Birthdays', token: '--event-pink' },
};

export const isEventColor = (value: unknown): value is EventColor => EVENT_COLORS.includes(value as EventColor);

/** An event over several days is a trip, whoever hosts it. */
export function eventKind(plan: Pick<Plan, 'date' | 'end_date' | 'end_time'> & { isGuest?: boolean }): EventKind {
  return planDays(plan, []) > 1 ? 'trip' : plan.isGuest ? 'guest' : 'host';
}

/** `key` is what the filter compares: the kind, or the person's own colour. */
export type Coded = { key: EventKind | EventColor; label: string; token: string };
/** `labels`: the colour they gave a whole kind, and their names for their own colours (founder, 28 Dec 2026). */
export function codeFor(kind: EventKind, own?: string | null, labels?: Labels): Coded {
  if (isEventColor(own)) return { key: own, label: labels?.names[own] ?? own[0].toUpperCase() + own.slice(1), token: `--event-${own}` };
  const color = labels?.colors[kind];
  return { key: kind, ...KINDS[kind], ...(color ? { token: `--event-${color}` } : {}) };
}

export const tokenColor = (token: string, alpha?: number) => `hsl(var(${token})${alpha === undefined ? '' : ` / ${alpha}`})`;
