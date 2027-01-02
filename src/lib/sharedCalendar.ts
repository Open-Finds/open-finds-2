import { addDays } from './planDays';
import { localDate } from './planner';
import { removePostPhotos, uploadPostPhotos } from './postPhotos';
import { supabase } from './supabase';
import { parseLocalDate } from './time';
import { isEventColor, type EventColor, type EventKind } from './eventColors';

/** The calendar for friends and family (founder, 28 Dec 2026): birthdays, each person's own reminders, colours by kind, and album days. */

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as unknown;
};
const me = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in first');
  return session.user.id;
};

/* ── Reminders ── */

export type Remind = 'week' | 'day' | '2h';
export const REMINDERS: { key: Remind; label: string }[] = [{ key: 'week', label: '1 week before' }, { key: 'day', label: 'Day before' }, { key: '2h', label: '2 hours before' }];
export const USUAL: Remind[] = ['day', '2h'];

/** Mine for one plan, or my usual ones when I never chose. */
export async function fetchPlanReminders(planId: string): Promise<Remind[]> {
  const uid = await me();
  const [own, usual] = await Promise.all([
    supabase.from('plan_reminders').select('remind').eq('plan_id', planId).eq('user_id', uid).maybeSingle(),
    supabase.from('notification_settings').select('event_reminders').eq('user_id', uid).maybeSingle(),
  ]);
  if (own.error) throw own.error;
  if (usual.error) throw usual.error;
  return (own.data?.remind ?? usual.data?.event_reminders ?? USUAL) as Remind[];
}
export async function savePlanReminders(planId: string, remind: Remind[]) {
  const { error } = await supabase.from('plan_reminders').upsert({ user_id: await me(), plan_id: planId, remind }, { onConflict: 'user_id,plan_id' });
  if (error) throw error;
}
/** For every plan I don't choose for on its own. */
export async function saveUsualReminders(remind: Remind[]) {
  const { error } = await supabase.from('notification_settings').upsert({ user_id: await me(), event_reminders: remind }, { onConflict: 'user_id' });
  if (error) throw error;
}

/* ── Answers ── */

export type Answer = 'in' | 'maybe' | 'declined' | 'pending';
/** What I said to each plan, on any phone. */
export const fetchMyAnswers = async (): Promise<Record<string, Answer>> =>
  Object.fromEntries((await call('my_plan_answers') as { plan_id: string; status: Answer }[] ?? []).map((r) => [r.plan_id, r.status]));

/* ── Colours by kind, and names for my own colours ── */

export type Labels = { colors: Partial<Record<EventKind, EventColor>>; names: Partial<Record<EventColor, string>> };
export const NO_LABELS: Labels = { colors: {}, names: {} };
export async function fetchLabels(): Promise<Labels> {
  const { data, error } = await supabase.from('calendar_labels').select('key, color, name');
  if (error) throw error;
  const out: Labels = { colors: {}, names: {} };
  for (const row of (data ?? []) as { key: string; color: string | null; name: string | null }[]) {
    if (isEventColor(row.key)) { if (row.name) out.names[row.key] = row.name; } else if (isEventColor(row.color)) out.colors[row.key as EventKind] = row.color;
  }
  return out;
}
/** A kind's colour, or a colour's name. Nothing: back to how it was. */
export async function saveLabel(key: EventKind | EventColor, value: string | null) {
  const user_id = await me(), table = supabase.from('calendar_labels');
  const { error } = value
    ? await table.upsert({ user_id, key, ...(isEventColor(key) ? { name: value, color: null } : { color: value, name: null }) }, { onConflict: 'user_id,key' })
    : await table.delete().eq('user_id', user_id).eq('key', key);
  if (error) throw error;
}

/* ── Birthdays ── */

export type BirthdayRemind = 'week' | 'day' | 'same';
export const BIRTHDAY_REMINDERS: { key: BirthdayRemind; label: string }[] = [{ key: 'week', label: '1 week before' }, { key: 'day', label: 'Day before' }, { key: 'same', label: 'On the day' }];
export const NAME_MAX = 60, NOTE_MAX = 500;
/** `friend_id`: a friend who shares theirs; only the reminder and note are mine. */
export type Birthday = { id: string; friend_id: string | null; name: string; day: number; month: number; year: number | null; note: string; remind: BirthdayRemind[]; /** Mine, and only I see it: a file name in the private photos. */ photo?: string | null };
export type BirthDate = { day: number; month: number; year: number | null };

export const fetchBirthdays = async () => (await call('my_birthdays') ?? []) as Birthday[];
/** A new one without an id, a change with one. A friend's keeps their own name and day. Photos have their own, `saveBirthdayPhoto`. */
export async function saveBirthday(b: Omit<Birthday, 'id' | 'photo'> & { id?: string }, photo?: Blob | null) {
  const user_id = await me(), mine = { note: b.note.trim(), remind: b.remind }, about = { name: b.name.trim(), day: b.day, month: b.month, year: b.year, ...mine };
  const { error } = b.friend_id
    ? await supabase.from('birthdays').upsert({ user_id, friend_id: b.friend_id, ...mine }, { onConflict: 'user_id,friend_id' })
    : b.id ? await supabase.from('birthdays').update(about).eq('id', b.id).eq('user_id', user_id) : await addBirthday({ user_id, ...about }, photo);
  if (error) throw error;
}
async function addBirthday(row: { user_id: string } & Record<string, unknown>, photo?: Blob | null) {
  const names = photo ? await uploadPostPhotos(row.user_id, [photo]) : [];
  const done = await supabase.from('birthdays').insert({ ...row, ...(names.length ? { photo: names[0] } : {}) });
  if (done.error) await removePostPhotos(names);
  return done;
}
/** A new photo, or none. The one before it goes once the new one is saved. Returns its name. */
export async function saveBirthdayPhoto(b: Pick<Birthday, 'id' | 'friend_id' | 'photo'>, photo: Blob | null): Promise<string | null> {
  const user_id = await me(), names = photo ? await uploadPostPhotos(user_id, [photo]) : [], mine = { photo: names[0] ?? null };
  const { data, error } = b.friend_id
    ? await supabase.from('birthdays').upsert({ user_id, friend_id: b.friend_id, ...mine }, { onConflict: 'user_id,friend_id' }).select('id')
    : await supabase.from('birthdays').update(mine).eq('id', b.id).eq('user_id', user_id).select('id');
  // Nothing changed: it was deleted on another phone.
  if (error || !data?.length) { await removePostPhotos(names); throw error ?? new Error('That birthday is no longer there.'); }
  if (b.photo) await removePostPhotos([b.photo]);
  return mine.photo;
}
export async function deleteBirthday({ id, photo }: Pick<Birthday, 'id' | 'photo'>) {
  const { error } = await supabase.from('birthdays').delete().eq('id', id).eq('user_id', await me());
  if (error) throw error;
  if (photo) await removePostPhotos([photo]);
}
export type OwnBirthday = BirthDate & { shared: boolean };
export async function fetchOwnBirthday(): Promise<OwnBirthday | null> {
  const { data, error } = await supabase.from('own_birthday').select('day, month, year, shared').eq('user_id', await me()).maybeSingle();
  if (error) throw error;
  return data as OwnBirthday | null;
}
export async function saveOwnBirthday(b: OwnBirthday | null) {
  const user_id = await me(), table = supabase.from('own_birthday');
  const { error } = b ? await table.upsert({ user_id, ...b }, { onConflict: 'user_id' }) : await table.delete().eq('user_id', user_id);
  if (error) throw error;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isLeap = (y: number) => new Date(y, 1, 29).getMonth() === 1;
/** The day it falls on in one year: 29 February is kept on the 28th in other years. */
export const birthdayIn = (b: Pick<BirthDate, 'day' | 'month'>, year: number) => `${year}-${pad(b.month)}-${pad(b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day)}`;
export function nextBirthday(b: Pick<BirthDate, 'day' | 'month'>, today = localDate()): string {
  const year = Number(today.slice(0, 4)), day = birthdayIn(b, year);
  return day >= today ? day : birthdayIn(b, year + 1);
}
/** "turns 30": only when the year is known, and never before they were born. */
export const turning = (b: Pick<BirthDate, 'year'>, on: string) => { const age = b.year ? Number(on.slice(0, 4)) - b.year : 0; return age > 0 ? `turns ${age}` : ''; };
export const birthdayDay = (date: string, long = false) => parseLocalDate(date).toLocaleDateString('en-AU', { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short' });
export const possessive = (name: string) => `${name}'s`;
/** Real days only. A year is optional. */
export function birthDateProblem(b: { day: number; month: number; year: number | null }, now = new Date()): string {
  if (!b.day || !b.month) return 'Choose the day and the month.';
  if (b.day > new Date(b.year ?? 2024, b.month, 0).getDate()) return 'That day is not in that month.';
  if (b.year !== null && (!Number.isInteger(b.year) || b.year < 1900 || b.year > now.getFullYear())) return `Use a year from 1900 to ${now.getFullYear()}, or leave it empty.`;
  return '';
}

/* ── Album days ── */

/** Whoever made it. No day: back to the photos' own. */
export const saveAlbumDay = (postId: string, day: string | null, end: string | null) => call('set_album_day', { p_post_id: postId, p_day: day, p_day_end: end });
/** Every day an album is on. */
export function outingDays(o: { day: string; dayEnd?: string | null }): string[] {
  const out = [o.day];
  while (o.dayEnd && out[out.length - 1] < o.dayEnd && out.length < 60) out.push(addDays(out[out.length - 1], 1));
  return out;
}
