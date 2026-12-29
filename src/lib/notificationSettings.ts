import { supabase } from './supabase';

/** What buzzes the phone (founder's plan, 20 Dec 2026). Everything still shows in the bell. */
export type NotificationSettings = {
  push_on: boolean;
  plans: boolean;
  reminders: boolean;
  friends: boolean;
  ai_save: boolean;
  suggestions: boolean;
};
export type NotificationGroup = Exclude<keyof NotificationSettings, 'push_on'>;

export const NOTIFICATION_DEFAULTS: NotificationSettings = {
  push_on: true, plans: true, reminders: true, friends: true, ai_save: true, suggestions: false,
};

export const NOTIFICATION_GROUPS: { key: NotificationGroup; label: string; hint: string }[] = [
  { key: 'plans', label: 'Plans', hint: 'Invites, a date set or moved, cancellations, replies to your plans' },
  { key: 'reminders', label: 'Reminders', hint: 'Before your plans, birthdays, and how it went. Choose when on each plan' },
  { key: 'friends', label: 'Friends', hint: 'Friend requests, comments and new photos in your albums' },
  { key: 'ai_save', label: 'AI Save', hint: 'When your venue is ready' },
  { key: 'suggestions', label: 'Suggestions', hint: 'A Friday nudge about your saved spots. At most once a week' },
];

const CACHE_KEY = 'unsaved.notificationSettings';

/** The last known switches on this device, for the AI Save screen (which has no time to ask the server). */
export function cachedNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return { ...NOTIFICATION_DEFAULTS, ...(JSON.parse(raw) as Partial<NotificationSettings>) };
  } catch { /* private mode or bad data */ }
  return NOTIFICATION_DEFAULTS;
}

function remember(settings: NotificationSettings) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

function pick(row: Partial<NotificationSettings> | null): NotificationSettings {
  const out = { ...NOTIFICATION_DEFAULTS };
  if (row) for (const key of Object.keys(out) as (keyof NotificationSettings)[]) if (typeof row[key] === 'boolean') out[key] = row[key] as boolean;
  return out;
}

export async function fetchNotificationSettings(userId: string): Promise<NotificationSettings> {
  const { data, error } = await supabase.from('notification_settings').select('push_on, plans, reminders, friends, ai_save, suggestions').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const settings = pick(data as Partial<NotificationSettings> | null);
  remember(settings);
  return settings;
}

export async function saveNotificationSettings(userId: string, settings: NotificationSettings): Promise<void> {
  const { error } = await supabase.from('notification_settings')
    .upsert({ user_id: userId, ...settings, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
  remember(settings);
}

/** Whether the AI Save "ready" notification may show on this phone. */
export function aiSaveMayNotify(): boolean {
  const s = cachedNotificationSettings();
  return s.push_on && s.ai_save;
}
