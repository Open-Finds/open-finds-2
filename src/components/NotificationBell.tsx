import { Bell } from 'lucide-react';

/** The top-right corner, level with the bell: what stands beside it (the profile picture on Home) uses this too. */
export const CORNER_TOP = 'top-[calc(env(safe-area-inset-top,0px)+1rem)]';

/**
 * The notification bell. The same button in the same corner on every page, and it stays there while the page
 * scrolls (founder, 16 Dec). Full-screen pages that cover the app's own bell draw this one in the same place.
 */
export function NotificationBell({ unreadCount = 0, onClick }: { unreadCount?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={`fixed right-4 z-50 flex size-11 items-center justify-center rounded-full border border-border bg-card text-primary-text shadow-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95 sm:right-5 ${CORNER_TOP}`}
      aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}>
      <Bell size={20} />
      {unreadCount > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground">
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  );
}
