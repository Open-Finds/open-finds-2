import { Bell } from 'lucide-react';
import { ProfileButton } from './ProfileButton';

/** The top-right pair on Home, Quick Find and venue pages: notifications, then the person's picture (founder, 16 Dec). */
export function HeaderActions({ unreadCount = 0, onNotifications, onSettings }: {
  unreadCount?: number;
  onNotifications?: () => void;
  onSettings?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      {onNotifications && (
        <button type="button" onClick={onNotifications} className="reference-bell"
          aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}>
          <Bell size={22} />
          {unreadCount > 0 && <span className="reference-unread">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>
      )}
      <ProfileButton onSettings={onSettings} />
    </div>
  );
}
