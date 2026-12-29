import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Bell } from 'lucide-react';
import { Switch } from './ui/switch';
import { startPhonePush } from '../lib/phonePush';
import {
  fetchNotificationSettings, saveNotificationSettings, NOTIFICATION_DEFAULTS, NOTIFICATION_GROUPS,
  type NotificationSettings,
} from '../lib/notificationSettings';

/**
 * In Settings: one main switch for phone notifications, then five groups.
 * The phone's own permission is separate: if it is off, say where to turn it on.
 */
export function NotificationSwitches({ userId }: { userId: string }) {
  const native = Capacitor.isNativePlatform();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [phone, setPhone] = useState<'on' | 'denied' | 'unavailable' | null>(null);

  useEffect(() => {
    let alive = true;
    fetchNotificationSettings(userId).then((s) => { if (alive) setSettings(s); }, () => { if (alive) setSettings(NOTIFICATION_DEFAULTS); });
    if (native) startPhonePush().then((state) => { if (alive) setPhone(state); }, () => { if (alive) setPhone('unavailable'); });
    return () => { alive = false; };
  }, [userId, native]);

  const change = async (next: NotificationSettings) => {
    const before = settings;
    setSettings(next); setSaving(true); setFailed(false);
    try {
      await saveNotificationSettings(userId, next);
      if (native && next.push_on && phone !== 'on') setPhone(await startPhonePush());
    } catch { setSettings(before); setFailed(true); } finally { setSaving(false); }
  };

  const on = settings?.push_on ?? true;
  return <section aria-labelledby="notifications-heading" className="mb-6 rounded-lg border border-border bg-card p-4">
    <div className="flex items-center gap-3">
      <Bell size={19} className="shrink-0 text-primary-text" aria-hidden />
      <div className="min-w-0 flex-1">
        <label id="notifications-heading" htmlFor="push-on" className="look-heading text-label">{native ? 'Phone notifications' : 'Notifications'}</label>
        <p id="push-on-hint" className="text-small text-muted-foreground">
          {on ? 'Only when it helps: plans, reminders and friends. Likes stay in the bell.' : 'Off. Everything still shows in the bell.'}
        </p>
      </div>
      <Switch id="push-on" aria-describedby="push-on-hint" checked={on} disabled={!settings || saving}
        onCheckedChange={(next) => settings && void change({ ...settings, push_on: next })} />
    </div>
    {native && on && phone === 'denied' && <p role="status" className="mt-3 rounded-md bg-muted p-3 text-small">
      Your phone is blocking notifications from The Unsaved. Open your phone&apos;s Settings, then Apps, The Unsaved, Notifications, and turn them on.
    </p>}
    {on && <ul className="mt-3 divide-y divide-border border-t border-border">
      {NOTIFICATION_GROUPS.filter((g) => native || g.key !== 'ai_save').map((g) => <li key={g.key} className="flex items-center gap-3 py-3">
        <div className="min-w-0 flex-1">
          <label htmlFor={`push-${g.key}`} className="text-label">{g.label}</label>
          <p id={`push-${g.key}-hint`} className="text-small text-muted-foreground">{g.hint}</p>
        </div>
        <Switch id={`push-${g.key}`} aria-describedby={`push-${g.key}-hint`} checked={settings?.[g.key] ?? NOTIFICATION_DEFAULTS[g.key]} disabled={!settings || saving}
          onCheckedChange={(next) => settings && void change({ ...settings, [g.key]: next })} />
      </li>)}
    </ul>}
    {on && <p className="mt-1 text-small text-muted-foreground">Nothing buzzes between 10pm and 8am, except a reminder on the day of your event.</p>}
    {failed && <p role="alert" className="mt-2 text-small text-destructive-text">That could not be saved. Check your connection and try again.</p>}
  </section>;
}
