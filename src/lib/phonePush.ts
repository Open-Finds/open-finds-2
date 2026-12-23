import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from './supabase';
import { navigate } from './router';

/**
 * Phone notifications in the Android app (Firebase). The website keeps its own
 * browser notifications (subscribeToPush). Firebase hands the app a token once
 * the person allows notifications; the token is saved to their account so the
 * server knows which phone to reach.
 */

/** Where a notification tap goes: only a page inside the app, never another site. */
export function notificationPath(url: unknown): string {
  if (typeof url !== 'string' || !url) return '/';
  let path = url.trim();
  if (path.startsWith('/#')) path = path.slice(2);
  else if (path.startsWith('#')) path = path.slice(1);
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || [...path].some((c) => c.charCodeAt(0) < 32)) return '/';
  return path;
}

let started = false;
const TOKEN_KEY = 'unsaved.phonePushToken';

/** Asks for permission (Android shows its own question once) and registers the phone. */
export async function startPhonePush(): Promise<'on' | 'denied' | 'unavailable'> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('PushNotifications')) return 'unavailable';
  if (!started) {
    started = true;
    await PushNotifications.addListener('registration', async ({ value }) => {
      try { localStorage.setItem(TOKEN_KEY, value); } catch { /* private mode */ }
      const { error } = await supabase.rpc('register_push_token', { p_token: value, p_platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android' });
      if (error) console.warn('[push] could not save this phone', error.message);
    });
    await PushNotifications.addListener('registrationError', (err) => {
      console.warn('[push] phone registration failed', err.error);
    });
    await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      navigate(notificationPath((notification.data as Record<string, unknown> | undefined)?.url));
    });
  }
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
    permission = await PushNotifications.requestPermissions();
  }
  if (permission.receive !== 'granted') return 'denied';
  await PushNotifications.register();
  return 'on';
}

/** On sign-out: this phone stops getting the account's notifications. */
export async function stopPhonePush(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('PushNotifications')) return;
  let token: string | null = null;
  try { token = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
  if (token) await supabase.from('device_push_tokens').delete().eq('token', token);
  try { await PushNotifications.unregister(); } catch { /* already off */ }
}
