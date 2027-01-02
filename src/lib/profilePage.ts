import { appBase } from './invite';
import { supabase, type SavedVenue } from './supabase';

/** A line about me and my three favourite places, which my friends see on my page (founder, 2 Jan 2027; 20270126120000). */
export const ABOUT_MAX = 80;
export const TOP_MAX = 3;
export type TopPlace = Pick<SavedVenue, 'id' | 'name' | 'address' | 'type' | 'lat' | 'lon' | 'tags' | 'photo_url'>;
export type ProfilePage = { bio: string; top: TopPlace[] };
export const NO_PAGE: ProfilePage = { bio: '', top: [] };

/** Mine, or a friend's. null: we are not friends. */
export async function fetchProfilePage(userId: string): Promise<ProfilePage | null> {
  const { data, error } = await supabase.rpc('friend_page', { p_user: userId });
  if (error) throw error;
  return data as ProfilePage | null;
}

/** Only what is given changes. */
export async function saveProfilePage(userId: string, { bio, top }: { bio?: string; top?: string[] }): Promise<void> {
  const { error } = await supabase.from('profile_pages').upsert({ user_id: userId, ...(bio === undefined ? {} : { bio: bio.trim().slice(0, ABOUT_MAX) }), ...(top ? { top_places: top.slice(0, TOP_MAX) } : {}) });
  if (error) throw error;
}

/** Someone I have been on a plan with, and the names of up to three of those plans, newest first. */
export type PlanPerson = { user_id: string; display_name: string; plans: string[] };
export async function fetchPeopleFromPlans(): Promise<PlanPerson[]> {
  const { data, error } = await supabase.rpc('people_from_plans');
  if (error) throw error;
  return (data ?? []) as PlanPerson[];
}

/** My link: whoever opens it can ask to be my friend in one tap. Empty where nothing can be shared (an app with no website). */
export function friendLink(username: string): string {
  const base = appBase();
  if (!base) return '';
  return /^https:\/\/[^/]+\/$/.test(base) && !/^https:\/\/localhost\//.test(base) ? `${base}u/${username}` : `${base}#/u/${username}`;
}
