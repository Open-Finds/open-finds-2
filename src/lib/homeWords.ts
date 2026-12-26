import { eventDay } from '../components/EventCard';
import { daySpan, shortDay } from './albums';
import { isUndecided } from './noDate';
import { addDays } from './planDays';
import { localDate } from './planner';
import type { Plan, SavedVenue } from './supabase';

/* How Home's tiles say when something is. */

/** The purple label: when it is, by its date. `short`: only the day, for a small tile. */
export function tagOf(plan: Plan, today: string, first: boolean, short = false) {
  const end = plan.end_date && plan.end_date > plan.date ? plan.end_date : null, day = (d: string) => shortDay(`${d}T12:00:00`);
  if (!isUndecided(plan) && plan.date <= today && end) return short ? 'On now' : `On now · until ${day(end)}`;
  if (short) return isUndecided(plan) ? eventDay(plan.date) : day(plan.date);
  return `${first ? 'Coming up next' : 'Coming up'} · ${isUndecided(plan) ? eventDay(plan.date) : end ? daySpan([`${plan.date}T12:00:00`, `${end}T12:00:00`]) : day(plan.date)}`;
}

export function whenOf(plan: Plan, today: string) {
  if (isUndecided(plan)) return eventDay(plan.date);
  return plan.date < today ? 'On now' : plan.date === today ? 'Today' : plan.date === addDays(today, 1) ? 'Tomorrow' : eventDay(plan.date);
}

/** "Just saved" for a week, then the day. */
export function savedWhen(venue: SavedVenue, today: string) {
  const at = new Date(venue.created_at);
  if (Number.isNaN(+at)) return '';
  if (localDate(at) > addDays(today, -7)) return 'Just saved';
  return `Saved ${at.toLocaleDateString('en-AU', at.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' })}`;
}
