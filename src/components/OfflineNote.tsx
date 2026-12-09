import { RefreshCw, WifiOff } from 'lucide-react';

/**
 * A small line above a screen showing the copy kept on the phone, when it
 * couldn't get a fresh one (founder, 8 Dec). It updates by itself once the
 * signal is back.
 */
export function OfflineNote({ offline, onRetry, className = '' }: { offline: boolean; onRetry?: () => void; className?: string }) {
  return (
    <div role="status" className={`mb-4 flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-small text-muted-foreground ${className}`}>
      <WifiOff size={16} aria-hidden className="shrink-0" />
      <span className="min-w-0 flex-1">{offline ? "You're offline. Showing your last copy." : "Couldn't refresh. Showing your last copy."}</span>
      {!offline && onRetry && <button type="button" onClick={onRetry} className="inline-flex min-h-11 shrink-0 items-center gap-1 px-2 font-medium text-info">
        <RefreshCw size={14} aria-hidden /> Try again
      </button>}
    </div>
  );
}
