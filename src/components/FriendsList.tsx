import { useState, useEffect, useRef } from 'react';
import { UserPlus, Check, X, Users, UserMinus, Loader2, AtSign } from 'lucide-react';
import {
  sendFriendRequest, acceptFriendRequest, declineFriendRequest, removeFriend,
  searchUsers, type FriendWithProfile, type PublicProfile,
} from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import type { useFriends } from '../lib/useFriends';
import { PersonInitial } from './PersonInitial';
import { checkActivitySharing } from '../lib/activitySharing';
import { LoadError } from './LoadError';
import { QuokkaLoading } from './Quokka';

/**
 * Add friends, behind the button on Discover (founder, 17 Dec): find, add and remove friends. Sharing a collection
 * with them is on Saved Venues.
 */
export function FriendsList({ friends: { friends, loading: friendsLoading, failed: friendsFailed, reload: loadFriends }, notice, onInvite, onClose }: {
  friends: ReturnType<typeof useFriends>; notice?: string; onInvite: () => void; onClose: () => void;
}) {
  const { session } = useAuth();
  const currentUserId = session?.user.id;
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  // Each keystroke starts a search; only the latest one may update the list.
  const searchSeq = useRef(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [removing, setRemoving] = useState<FriendWithProfile | null>(null);

  // Search as you type: anyone whose username or name contains the text.
  useEffect(() => {
    const seq = ++searchSeq.current;
    if (!searchQuery.trim().replace(/^@/, '')) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      setSearchError(null);
      try {
        const results = await searchUsers(searchQuery);
        if (seq === searchSeq.current) setSearchResults(results);
      } catch {
        if (seq === searchSeq.current) setSearchError('Search failed. Try again.');
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSendRequest = async (targetId: string) => {
    setActionLoading(targetId);
    try {
      await sendFriendRequest(targetId);
      await loadFriends();
      setSearchResults([]);
      setSearchQuery('');
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : 'Failed to send request.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAccept = async (friendshipId: string) => {
    setActionLoading(friendshipId);
    try {
      await acceptFriendRequest(friendshipId);
      await loadFriends();
      // A first friend: time to tell them their saves will show.
      if (currentUserId) void checkActivitySharing(currentUserId);
    } catch { /* ignore */ } finally {
      setActionLoading(null);
    }
  };

  const handleDecline = async (friendshipId: string) => {
    setActionLoading(friendshipId);
    try {
      await declineFriendRequest(friendshipId);
      await loadFriends();
    } catch { /* ignore */ } finally {
      setActionLoading(null);
    }
  };

  const acceptedFriends = friends.filter((f) => f.status === 'accepted');
  const pendingIncoming = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const pendingOutgoing = friends.filter((f) => f.status === 'pending' && f.direction === 'outgoing');

  const friendshipWith = (userId: string) =>
    friends.find((f) => f.user_id === userId && (f.status === 'accepted' || f.status === 'pending'));

  return (
    <FullPage title="Your friends" onBack={onClose}>
      <p className="mt-3 text-small tabular-nums text-muted-foreground">{acceptedFriends.length} {acceptedFriends.length === 1 ? 'friend' : 'friends'} connected</p>
          <div className="mt-4 space-y-6">
            {/* Search */}
            <div>
              <div className="relative">
                <AtSign size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Find a friend"
                  placeholder="Search by name or username"
                  className="w-full rounded-md border border-input bg-card dark:bg-background py-3.5 pl-11 pr-4 text-foreground placeholder:text-muted-foreground outline-none transition-all focus:border-ring"
                />
                {searching && (
                  <Loader2 size={17} className="absolute right-4 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground" />
                )}
              </div>

              {searchError && (
                <p className="mt-2 text-sm text-destructive-text">{searchError}</p>
              )}

              {searchResults.length > 0 && (
                <ul className="mt-3 divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
                  {searchResults.map((person) => {
                    const friendship = friendshipWith(person.id);
                    return (
                      <li key={person.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{person.display_name}</p>
                          {person.username && (
                            <p className="truncate text-sm text-muted-foreground">@{person.username}</p>
                          )}
                        </div>
                        {person.id === currentUserId ? (
                          <span className="shrink-0 text-sm text-muted-foreground">That's you!</span>
                        ) : friendship?.status === 'accepted' ? (
                          <span className="shrink-0 text-sm text-success">Friends</span>
                        ) : friendship ? (
                          <span className="shrink-0 text-sm text-muted-foreground">Pending</span>
                        ) : (
                          <button
                            onClick={() => handleSendRequest(person.id)}
                            disabled={actionLoading === person.id}
                            className="btn-secondary btn-sm shrink-0"
                          >
                            <UserPlus size={15} /> Add
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {searchResults.length === 0 && !searching && !searchError && searchQuery.trim().replace(/^@/, '') && (
                <p className="mt-3 text-sm text-muted-foreground">No users match "{searchQuery.trim()}".</p>
              )}
            </div>

            <button type="button" className="btn-outline w-full" onClick={onInvite}><UserPlus size={17} aria-hidden />Invite friends to the app</button>
            {notice && <p role="status" className="text-small text-primary-text">{notice}</p>}

            {/* Pending incoming */}
            {pendingIncoming.length > 0 && (
              <div>
                <div className="reference-section-heading"><h2><span className="reference-stroke">Wants</span> to be friends ({pendingIncoming.length})</h2></div>
                <div className="grid gap-3">
                  {pendingIncoming.map((f) => (
                    <div key={f.friendship_id} className="flow-box flex items-center gap-3 border border-border bg-card p-4">
                      <PersonInitial name={f.display_name} />
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <p className="font-semibold text-foreground">{f.display_name}</p>
                        {f.username && <p className="text-sm text-muted-foreground">@{f.username}</p>}
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAccept(f.friendship_id)}
                          disabled={actionLoading === f.friendship_id}
                          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all active:scale-90 disabled:opacity-50"
                          aria-label={`Accept ${f.display_name}`}
                        >
                          <Check size={17} />
                        </button>
                        <button
                          onClick={() => handleDecline(f.friendship_id)}
                          disabled={actionLoading === f.friendship_id}
                          className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-destructive-text transition-all active:scale-90 hover:bg-destructive-soft disabled:opacity-50"
                          aria-label={`Decline ${f.display_name}`}
                        >
                          <X size={17} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Accepted friends */}
            <div>
              <div className="reference-section-heading"><h2><span className="reference-stroke">Connected</span> with you ({acceptedFriends.length})</h2></div>
              {friendsLoading ? (
                <QuokkaLoading />
              ) : friendsFailed && friends.length === 0 ? (
                <LoadError onRetry={loadFriends} />
              ) : acceptedFriends.length === 0 ? (
                <div className="rounded-lg border border-border bg-card p-8 text-center">
                  <Users size={32} className="mx-auto mb-3 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Good plans need good company. Invite friends to join, or search by username to send a request.</p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {acceptedFriends.map((f) => (
                    <div key={f.friendship_id} className="adventure-card flow-box flex items-center gap-3 border border-border bg-card p-4">
                      <PersonInitial name={f.display_name} />
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <p className="font-semibold text-foreground">{f.display_name}</p>
                        {f.username && <p className="text-sm text-muted-foreground">@{f.username}</p>}
                      </div>
                      <button
                        onClick={() => setRemoving(f)}
                        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-destructive-text transition-all active:scale-90 hover:bg-destructive-soft"
                        aria-label={`Remove ${f.display_name}`}
                      >
                        <UserMinus size={17} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending outgoing */}
            {pendingOutgoing.length > 0 && (
              <div>
                <div className="reference-section-heading"><h2><span className="reference-stroke">Waiting</span> for an answer ({pendingOutgoing.length})</h2></div>
                <div className="grid gap-3">
                  {pendingOutgoing.map((f) => (
                    <div key={f.friendship_id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
                      <PersonInitial name={f.display_name} />
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <p className="font-semibold text-foreground">{f.display_name}</p>
                        {f.username && <p className="text-sm text-muted-foreground">@{f.username}</p>}
                      </div>
                      <span className="text-sm text-warning">Waiting...</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        <ConfirmDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}
          title={removing ? `Remove ${removing.display_name}?` : ''} body="You will stop seeing each other's posts, saves, visits and ratings." confirm="Remove friend"
          onConfirm={async () => { if (removing) { await removeFriend(removing.friendship_id); await loadFriends(); } }} />
    </FullPage>
  );
}
