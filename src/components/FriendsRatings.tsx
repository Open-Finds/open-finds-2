import { useEffect, useState } from 'react';
import { Star, UserPlus } from 'lucide-react';
import { fetchFriendsRatings, type FriendRating } from '../lib/supabase';
import { APP_URL, shareOrCopy } from '../lib/invite';

/**
 * What the person's friends gave this place (founder, 15 Dec: ratings are private except to friends).
 * On someone else's venue it only appears when a friend has rated it.
 */
export function FriendsRatings({ venueId, owned }: { venueId: string; owned: boolean }) {
  const [ratings, setRatings] = useState<FriendRating[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [invited, setInvited] = useState('');
  useEffect(() => {
    let current = true;
    setRatings(null); setFailed(false);
    (async () => fetchFriendsRatings(venueId))()
      .then((rows) => { if (current) setRatings(rows); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [venueId]);

  const invite = async () => {
    try {
      if (await shareOrCopy('The Unsaved', 'Good plans need good company. Join me on The Unsaved.', APP_URL) === 'copied') setInvited('App link copied.');
    } catch { setInvited('Could not share the app. Try again.'); }
  };

  if (!owned && !ratings?.length) return null;
  return (
    <div className={owned ? 'mt-4 border-t border-border pt-4' : 'mt-4 rounded-[19px] border border-border/70 bg-card p-4 shadow-1 dark:border-border dark:shadow-none'}>
      <h3 className={owned ? 'text-label' : 'text-heading font-bold'}>Friends’ ratings</h3>
      {failed ? <p className="mt-1 text-small text-muted-foreground">Friends’ ratings could not load.</p>
        : !ratings ? <p role="status" className="mt-1 text-small text-muted-foreground">Loading friends’ ratings…</p>
        : ratings.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Friends’ ratings">{ratings.map((r) => (
            <li key={r.user_id} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-small">
              <span className="truncate">{r.display_name}</span>
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums" aria-label={`${r.rating} out of 5`}>
                <Star size={14} className="text-primary-text" fill="currentColor" aria-hidden />{r.rating}
              </span>
            </li>
          ))}</ul>
        ) : (
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <p className="text-small text-muted-foreground">None of your friends have rated this yet.</p>
            <button type="button" onClick={invite} className="btn-outline btn-sm"><UserPlus size={16} aria-hidden />Invite friends</button>
          </div>
        )}
      {invited && <p role="status" className="mt-2 text-small text-muted-foreground">{invited}</p>}
    </div>
  );
}
