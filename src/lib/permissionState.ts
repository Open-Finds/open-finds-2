import { useCallback, useEffect, useState } from 'react';

/** What the phone or browser says about a permission: allowed, blocked, not asked yet, or it doesn't say. */
export type PermissionNow = 'on' | 'blocked' | 'ask' | 'unknown';
const WORDS: Record<PermissionNow, string> = { on: 'Allowed', blocked: 'Blocked', ask: 'Not asked yet', unknown: '' };
export const permissionWords = (state: PermissionNow | null) => state ? WORDS[state] : '';
const read = (state: string): PermissionNow => state === 'granted' ? 'on' : state === 'denied' ? 'blocked' : 'ask';

/** Follows it while the page is open: it changes in the phone's own settings, not here. */
export function useLocationState(): PermissionNow | null {
  const [now, setNow] = useState<PermissionNow | null>(null);
  useEffect(() => {
    let live = true, status: PermissionStatus | undefined;
    const update = () => { if (live && status) setNow(read(status.state)); };
    (async () => {
      try { status = await navigator.permissions.query({ name: 'geolocation' }); update(); status.addEventListener?.('change', update); }
      catch { if (live) setNow('unknown'); }
    })();
    return () => { live = false; status?.removeEventListener?.('change', update); };
  }, []);
  return now;
}

export const notificationState = (): PermissionNow => typeof Notification === 'undefined' ? 'unknown' : read(Notification.permission);
/** The browser's notifications (not the Android app's, which has its own). */
export function useNotificationState() {
  const [now, setNow] = useState(notificationState);
  return [now, useCallback(() => setNow(notificationState()), [])] as const;
}
