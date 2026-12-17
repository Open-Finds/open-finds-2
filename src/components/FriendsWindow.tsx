import { useState, useEffect, useCallback, useRef } from 'react';
import {
  UserPlus, Check, X, Users, UserMinus,
  Plus, ChevronRight, Loader2, FolderOpen, AtSign,
} from 'lucide-react';
import {
  sendFriendRequest, acceptFriendRequest, declineFriendRequest, removeFriend,
  searchUsers, saveSeenTips,
  fetchCollections, fetchCollectionMembers, createCollection, removeCollectionMember,
  type FriendWithProfile, type Collection, type PublicProfile,
} from '../lib/supabase';
import { navigate } from '../lib/router';
import { GROUPS_TIP, keepSeenTips, seenTips, TIPS_OFF } from '../lib/tips';
import { useAuth } from '../context/AuthContext';
import { ShareCollectionModal } from './ShareCollectionModal';
import { ConfirmDialog } from './ConfirmDialog';
import { GroupsHint } from './GroupsHint';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import type { useFriends } from '../lib/useFriends';
import { PersonInitial } from './PersonInitial';
import { checkActivitySharing } from '../lib/activitySharing';
import { LoadError } from './LoadError';
import { hasCached, useCachedState } from '../lib/cache';
import { QuokkaLoading } from './Quokka';

// Friend groups were replaced by group collections (client, 2026-10-05): a
// group is now a shared collection that everyone in it can add venues to.
type Tab = 'friends' | 'collections';
const TAB_LABELS: Record<Tab, string> = { friends: 'Friends', collections: 'Groups' };

/** One of my collections, with how many friends it's shared with. */
type MyCollection = Collection & { memberCount: number };

/**
 * Friends, behind the small button on Discover (founder, 17 Dec: the list is not a main feature): find, add and
 * remove friends, and group collections. What friends see of mine is in Settings.
 */
export function FriendsWindow({ friends: { friends, loading: friendsLoading, failed: friendsFailed, reload: loadFriends }, onInvite, onClose }: {
  friends: ReturnType<typeof useFriends>; onInvite: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('friends');
  const { session } = useAuth();
  const currentUserId = session?.user.id;
  // Once per account: how to build a collection together (founder, 17 Dec).
  const [hint, setHint] = useState<'point' | 'create' | null>(() => {
    const seen = session ? seenTips(session.user) : null;
    return !seen || seen.has(GROUPS_TIP) || seen.has(TIPS_OFF) ? null : 'point';
  });
  const openTab = (next: Tab) => {
    setTab(next);
    if (next === 'collections') setHint((now) => now && 'create');
  };
  const endHint = () => {
    setHint(null);
    if (!session) return;
    const seen = seenTips(session.user).add(GROUPS_TIP);
    keepSeenTips(session.user.id, seen);
    void saveSeenTips([...seen]).catch(() => {});
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  // Each keystroke starts a search; only the latest one may update the list.
  const searchSeq = useRef(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [removing, setRemoving] = useState<FriendWithProfile | null>(null);

  // Group collections state
  const [mine, setMine] = useCachedState<MyCollection[]>('friends:my-collections', []);
  const [sharedWithMe, setSharedWithMe] = useCachedState<Collection[]>('friends:shared-collections', []);
  const [collectionsLoading, setCollectionsLoading] = useState(() => !hasCached('friends:shared-collections'));
  const [collectionsFailed, setCollectionsFailed] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [sharing, setSharing] = useState<Collection | null>(null);

  const loadCollections = useCallback(async () => {
    if (!hasCached('friends:shared-collections')) setCollectionsLoading(true);
    setCollectionsFailed(false);
    try {
      // fetchCollections returns everything I can access: my own, and the
      // ones friends have added me to.
      const all = await fetchCollections();
      const own = all.filter((c) => c.user_id === session?.user.id);
      const counts = await Promise.all(own.map((c) => fetchCollectionMembers(c.id).then((m) => m.length).catch(() => 0)));
      setMine(own.map((c, i) => ({ ...c, memberCount: counts[i] })));
      setSharedWithMe(all.filter((c) => c.user_id !== session?.user.id));
    } catch {
      setCollectionsFailed(true);
    } finally {
      setCollectionsLoading(false);
    }
  }, [session?.user.id, setMine, setSharedWithMe]);

  useEffect(() => { if (tab === 'collections') loadCollections(); }, [tab, loadCollections]);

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

  // A new group collection opens straight into "add friends".
  const handleCreateCollection = async () => {
    const name = newCollectionName.trim();
    if (!name) return;
    setCreatingCollection(true);
    setCollectionError(null);
    try {
      const created = await createCollection(name);
      setNewCollectionName('');
      setMine((prev) => [{ ...created, memberCount: 0 }, ...prev]);
      setSharing(created);
    } catch (e) {
      setCollectionError(e instanceof Error ? e.message : "Couldn't create that collection.");
    } finally {
      setCreatingCollection(false);
    }
  };

  const handleLeaveCollection = async (collectionId: string) => {
    if (!session?.user.id) return;
    try {
      await removeCollectionMember(collectionId, session.user.id);
      await loadCollections();
    } catch { /* ignore */ }
  };

  const acceptedFriends = friends.filter((f) => f.status === 'accepted');
  const pendingIncoming = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const pendingOutgoing = friends.filter((f) => f.status === 'pending' && f.direction === 'outgoing');

  const friendshipWith = (userId: string) =>
    friends.find((f) => f.user_id === userId && (f.status === 'accepted' || f.status === 'pending'));

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8">Your friends</DialogTitle>
          <DialogDescription className="tabular-nums">{acceptedFriends.length} {acceptedFriends.length === 1 ? 'friend' : 'friends'} connected</DialogDescription>
        </DialogHeader>
        <div className="min-w-0">
        {/* Tab switcher */}
        <div className="mb-4 flex min-h-11 gap-1 rounded-md bg-muted p-1" role="tablist">
          {(['friends', 'collections'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => openTab(t)}
              role="tab"
              aria-selected={tab === t}
              className={`text-small flex-1 rounded-sm border px-2 transition-colors ${
                tab === t ? 'border-border bg-card text-foreground shadow-1' : 'border-transparent text-muted-foreground hover:text-foreground'
              } ${hint === 'point' && t === 'collections' ? 'outline outline-2 outline-ring' : ''}`}
            >
              {TAB_LABELS[t]}{t === 'friends' && pendingIncoming.length > 0 && <span className="ml-1.5 inline-grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground" aria-label={`${pendingIncoming.length} friend requests`}>{pendingIncoming.length}</span>}
            </button>
          ))}
        </div>

        {hint && (hint === 'point' || tab === 'collections') && <GroupsHint step={hint} onShow={() => openTab('collections')} onDone={endHint} />}

        {/* ── FRIENDS TAB ── */}
        {tab === 'friends' && (
          <div className="space-y-6">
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
        )}

        {/* ── GROUP COLLECTIONS TAB ── */}
        {tab === 'collections' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-subheading">Collab on a collection with friends</h3>
              <p className="mt-1 text-small text-muted-foreground">
                Name a new one, or add friends to one you have. Everyone in it can add places and save any of them.
              </p>
            </div>

            <div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void handleCreateCollection(); }}
                  placeholder="New group collection (e.g. Sydney eats)"
                  className="min-w-0 flex-1 rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground outline-none focus:border-ring"
                />
                <button
                  onClick={handleCreateCollection}
                  disabled={creatingCollection || !newCollectionName.trim()}
                  className="btn-primary shrink-0"
                >
                  {creatingCollection ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                  Create
                </button>
              </div>
              {collectionError && <p className="mt-2 text-sm text-destructive-text">{collectionError}</p>}
            </div>

            {collectionsLoading ? (
              <QuokkaLoading />
            ) : collectionsFailed && mine.length === 0 && sharedWithMe.length === 0 ? (
              <LoadError onRetry={loadCollections} />
            ) : (
              <>
                {(() => {
                  const groupCollections = [
                    ...mine.filter((c) => c.memberCount > 0).map((c) => ({ c, owned: true, count: c.memberCount + 1 })),
                    ...sharedWithMe.map((c) => ({ c, owned: false, count: 0 })),
                  ];
                  return groupCollections.length === 0 ? (
                    <div className="rounded-lg border border-border bg-card p-6 text-center">
                      <FolderOpen size={28} className="mx-auto mb-2 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">No group collections yet. Create one above and add your friends.</p>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {groupCollections.map(({ c, owned, count }) => (
                        <div key={c.id} className="card flex items-center justify-between gap-3">
                          <button
                            onClick={() => { onClose(); navigate(`/venues?collection=${c.id}`); }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <FolderOpen size={20} className="shrink-0 text-primary-text" />
                            <span className="min-w-0">
                              <span className="look-heading block truncate font-semibold text-foreground">{c.name}</span>
                              <span className="block text-xs text-muted-foreground">
                                {owned ? `Yours · ${count} people` : 'Shared with you'}
                              </span>
                            </span>
                            <ChevronRight size={16} className="ml-auto shrink-0 text-muted-foreground" />
                          </button>
                          {owned ? (
                            <button
                              onClick={() => setSharing(c)}
                              aria-label={`Add friends to ${c.name}`}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info text-info-foreground transition-opacity hover:opacity-90"
                            >
                              <UserPlus size={16} />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleLeaveCollection(c.id)}
                              aria-label={`Leave ${c.name}`}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive-text"
                            >
                              <UserMinus size={16} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* My collections nobody else is in yet: one tap makes them a group collection. */}
                {mine.some((c) => c.memberCount === 0) && (
                  <div>
                    <div className="reference-section-heading"><h2><span className="reference-stroke">Your</span> other collections</h2></div>
                    <div className="grid gap-3">
                      {mine.filter((c) => c.memberCount === 0).map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
                          <span className="truncate text-sm text-foreground">{c.name}</span>
                          <button
                            onClick={() => setSharing(c)}
                            className="flex shrink-0 items-center gap-1.5 rounded-md bg-info px-3 py-1.5 text-xs font-medium text-info-foreground transition-all hover:opacity-90 active:scale-95"
                          >
                            <UserPlus size={13} /> Add friends
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {sharing && (
              <ShareCollectionModal
                collection={sharing}
                open
                onOpenChange={(open) => { if (!open) { setSharing(null); void loadCollections(); } }}
              />
            )}
          </div>
        )}
        <ConfirmDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}
          title={removing ? `Remove ${removing.display_name}?` : ''} body="You will stop seeing each other's posts, saves, visits and ratings." confirm="Remove friend"
          onConfirm={async () => { if (removing) { await removeFriend(removing.friendship_id); await loadFriends(); } }} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
