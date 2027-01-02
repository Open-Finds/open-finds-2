import { useState, useEffect, useCallback, useLayoutEffect } from 'react';
import { PageHead } from '../components/PageHead';
import { Bell, CheckCheck, ExternalLink, X } from 'lucide-react';
import {
  fetchNotifications, markNotificationRead, markAllNotificationsRead,
  type NotificationItem,
} from '../lib/supabase';
import { navigate } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import { hasCached, useCachedState } from '../lib/cache';
import { LoadError } from '../components/LoadError';
import { describeItem, removeFromInbox, useAiSaveInbox, type AiSaveItem } from '../lib/aiSaveInbox';
import { linkHref } from '../lib/links';
import { QuokkaLoading } from '../components/Quokka';

/** Screenshots have no post to open. */
const postLink = (item: AiSaveItem) => /^(?:https?:\/\/|www\.)/i.test(item.link) ? linkHref(item.link) : null;

export function NotificationsPage({ onBack, onLeave = onBack, onRead, onOpenFriends, onOpenAiSave }: {
  /** Back to the page underneath. */ onBack: () => void; /** A notification was opened, somewhere else. */ onLeave?: () => void;
  /** The list was read again, or something in it was: the bell counts again. */ onRead?: () => void; /** A memory of mine, or without one Discover; `people` opens the list of friends on it. */
  onOpenFriends: (memory?: string, people?: boolean) => void; onOpenAiSave: (item: AiSaveItem) => void;
}) {
  const { refreshProfile, session } = useAuth();
  const aiSaves = useAiSaveInbox(session?.user.id);
  const [notifications, setNotifications] = useCachedState<NotificationItem[]>('notifications', []);
  // Seen before: show that while the fresh list loads.
  const [loading, setLoading] = useState(() => !hasCached('notifications'));
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!hasCached('notifications')) setLoading(true);
    setFailed(false);
    try {
      setNotifications(await fetchNotifications());
      onRead?.();
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
    // Only its latest version matters: the list is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setNotifications]);

  useEffect(() => { load(); }, [load]);
  // It opens where the page before it was scrolled to, which hid the newest one.
  useLayoutEffect(() => { window.scrollTo?.({ top: 0, behavior: 'instant' }); }, []);

  const handleClick = async (n: NotificationItem) => {
    if (!n.read) {
      await markNotificationRead(n.id);
      setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, read: true } : x));
      onRead?.();
    }
    const data = n.data ?? {};
    // Older RSVP notifications only carry a link (/plan/<id>), not the id.
    const planId =
      typeof data.plan_id === 'string'
        ? data.plan_id
        : typeof data.url === 'string'
          ? data.url.match(/\/plan\/([0-9a-f-]{36})/i)?.[1]
          : undefined;

    switch (n.type) {
      case 'friend_request':
        onOpenFriends(undefined, true);
        return;
      case 'friend_accepted':
      case 'free_keen':
        onOpenFriends();
        return;
      case 'post_like':
      case 'post_comment':
      case 'memory_added':
      case 'memory_photos':
        onOpenFriends(typeof data.post_id === 'string' ? data.post_id : undefined);
        return;
      case 'collection_shared':
        if (typeof data.collection_id === 'string') navigate(`/venues?collection=${data.collection_id}`);
        break;
      case 'plan_invite':
        if (planId) navigate(`/plan/${planId}`);
        break;
      case 'review_photos':
        navigate('/admin/reports');
        break;
      case 'team_role':
        // Made a worker or manager: their new tab, with the role loaded.
        await refreshProfile();
        navigate('/admin');
        break;
      default:
        // RSVPs and anything else about a plan: the host's dashboard.
        if (planId) navigate(`/plan/${planId}/dashboard`);
    }
    // Navigating to the page already open fires no route change; close the
    // list either way so the tap always lands somewhere.
    onLeave();
  };

  const handleMarkAll = async () => {
    await markAllNotificationsRead();
    setNotifications((prev) => prev.map((x) => ({ ...x, read: true })));
    onRead?.();
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;
    return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  };

  return (
    <div className="ux-page ux-narrow">
      <PageHead title="Notifications" onBack={onBack} />

      <div className="mx-auto w-full">
        <div className="mb-4 flex items-center justify-end">
          {notifications.some((n) => !n.read) && (
            <button
              onClick={handleMarkAll}
              className="flex min-h-11 items-center gap-1.5 text-small font-semibold text-info"
            >
              <CheckCheck size={16} /> Mark all read
            </button>
          )}
        </div>

        {aiSaves.length > 0 && (
          <section aria-label="AI Save" className="mb-4 space-y-2">
            {aiSaves.map((item) => {
              const { title, body, ready } = describeItem(item);
              return (
                <div key={item.link} className="rounded-md border border-border bg-card"><div className="flex items-stretch gap-1">
                  <button
                    onClick={() => onOpenAiSave(item)}
                    disabled={!ready}
                    className="flex min-w-0 flex-1 items-start gap-3 rounded-md p-4 text-left"
                  >
                    <div className={`mt-1 h-2 w-2 shrink-0 rounded-full ${ready && !item.doneAt ? 'bg-primary' : 'bg-transparent'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-bold text-foreground">{title}</p>
                      <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>
                      <p className="mt-1 text-xs text-muted-foreground">AI Save · {formatTime(new Date(item.at).toISOString())}</p>
                    </div>
                  </button>
                  <button
                    onClick={() => void removeFromInbox(item.link)}
                    aria-label={`Remove ${title}`}
                    className="flex size-11 shrink-0 items-center justify-center self-center rounded-full text-muted-foreground hover:bg-muted"
                  >
                    <X size={18} />
                  </button></div>
                  {/* The post itself, whatever was found: its link used to be out of reach once nothing was (founder, 30 Dec 2026). */}
                  {postLink(item) && <a href={postLink(item)!} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 border-t border-border px-4 text-small font-semibold text-info"><ExternalLink size={16} className="shrink-0" aria-hidden />Open the post</a>}
                </div>
              );
            })}
          </section>
        )}

        {loading ? (
          <QuokkaLoading />
        ) : failed && notifications.length === 0 ? (
          <LoadError onRetry={load} />
        ) : notifications.length === 0 ? aiSaves.length === 0 && (
          <div className="rounded-lg border border-border bg-card p-8 text-center">
            <Bell size={32} className="mx-auto mb-3 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No notifications yet.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => (
              <button
                key={n.id}
                onClick={() => handleClick(n)}
                className={`flex w-full items-start gap-3 rounded-md border p-4 text-left transition-all ${
                  n.read
                    ? 'border-border bg-card opacity-60'
                    : 'border-border bg-card hover:border-input'
                }`}
              >
                <div className={`mt-1 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-primary'}`} />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm ${n.read ? 'font-medium text-foreground' : 'font-bold text-foreground'}`}>
                    {n.title}
                  </p>
                  {n.body && (
                    <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">{formatTime(n.created_at)}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
