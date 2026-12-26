import { useState, useEffect, useCallback } from 'react';
import {
  fetchFriends,
  inviteUserToPlan,
  fetchInvitedUserIdsForPlan,
  type FriendWithProfile,
} from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { X, User, Check, Send, Lock, Link2 } from 'lucide-react';

/** The tick box on each row: visible before it's ticked, so it reads as a choice. */
function Checkbox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-all ${
        checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-transparent'
      }`}
    >
      {checked && <Check size={14} strokeWidth={3} />}
    </span>
  );
}

export function InviteFriendsModal({
  open,
  onClose,
  planId,
  onShareLink,
}: {
  open: boolean;
  onClose: () => void;
  planId: string;
  /** Adds an orange "Share link" button at the bottom (the event page, founder 8 Dec). */
  onShareLink?: () => void;
}) {
  const { session } = useAuth();
  const [friends, setFriends] = useState<FriendWithProfile[]>([]);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const [selectedFriends, setSelectedFriends] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [f, invited] = await Promise.all([
        fetchFriends(),
        fetchInvitedUserIdsForPlan(planId),
      ]);
      setFriends(f.filter((fr) => fr.status === 'accepted'));
      setInvitedIds(invited);
    } catch {
      setError('Failed to load contacts');
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    if (open && session) {
      setSelectedFriends(new Set());
      setSuccess(null);
      setError(null);
      load();
    }
  }, [open, session, load]);

  const toggleFriend = (userId: string) => {
    setSelectedFriends((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleSend = async () => {
    setSending(true);
    setError(null);
    setSuccess(null);
    try {
      let count = 0;
      for (const uid of selectedFriends) {
        if (!invitedIds.has(uid)) {
          await inviteUserToPlan(planId, uid);
          count++;
        }
      }
      if (count === 0) {
        setError('Everyone you selected has already been invited.');
      } else {
        setSuccess(`Invitations sent to ${count} ${count === 1 ? 'person' : 'people'}!`);
        setSelectedFriends(new Set());
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send invitations');
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  const hasSelection = selectedFriends.size > 0;
  // Friend groups were retired; "Select all" covers inviting everyone at once.
  const invitable = friends.filter((f) => !invitedIds.has(f.user_id));
  const allSelected = invitable.length > 0 && invitable.every((f) => selectedFriends.has(f.user_id));

  return (
    <div
      // Above the bottom tab bar (z-50), which otherwise covers the Send button on phones.
      className="fixed inset-0 z-[60] flex items-center justify-center bg-scrim/60 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Invite Friends"
        // A centred pop-up window, not a sheet from the bottom (founder, 8 Dec).
        className="flex max-h-[80dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border p-5">
          <div>
            <h2 className="text-heading text-foreground">Invite Friends</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Send in-app invitations with notifications
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-muted-foreground transition-colors hover:text-primary-text"
          >
            <X size={24} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {!session ? (
            <div className="py-10 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                <Lock size={20} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground">
                Sign in to invite friends
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Create an account or log in to use in-app invitations.
              </p>
            </div>
          ) : loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Loading...
            </p>
          ) : (
            <>
              {error && (
                <p className="mb-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
                  {error}
                </p>
              )}
              {success && (
                <p className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
                  {success}
                </p>
              )}

              {/* Friends section */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <User size={16} className="text-muted-foreground" /> Friends
                  </h3>
                  {invitable.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSelectedFriends(allSelected ? new Set() : new Set(invitable.map((f) => f.user_id)))}
                      className="text-xs font-semibold text-info underline-offset-2 hover:underline"
                    >
                      {allSelected ? 'Clear' : 'Select all'}
                    </button>
                  )}
                </div>
                {friends.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No friends yet. Add friends from the Friends tab first.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => {
                      const isInvited = invitedIds.has(f.user_id);
                      const isSelected = selectedFriends.has(f.user_id);
                      return (
                        <button
                          key={f.user_id}
                          onClick={() => toggleFriend(f.user_id)}
                          disabled={isInvited}
                          aria-pressed={isSelected}
                          className={`flex w-full items-center gap-3 rounded-md border p-3 text-left transition-all disabled:opacity-40 ${
                            isSelected
                              ? 'border-primary bg-card ring-2 ring-inset ring-primary'
                              : 'border-border bg-card hover:border-input'
                          }`}
                        >
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-soft-foreground">
                            {f.display_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1">
                            <p className="text-sm font-medium text-foreground">
                              {f.display_name}
                            </p>
                            {f.username && (
                              <p className="text-xs text-muted-foreground">
                                @{f.username}
                              </p>
                            )}
                          </div>
                          {isInvited ? (
                            <span className="text-xs font-medium text-success">
                              Invited
                            </span>
                          ) : (
                            <Checkbox checked={isSelected} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {((session && !loading) || onShareLink) && (
          <div className="space-y-2 border-t border-border p-5">
            {session && !loading && <button
              onClick={handleSend}
              disabled={!hasSelection || sending}
              className={`${onShareLink ? 'btn-outline' : 'btn-primary'} w-full`}
            >
              <Send size={18} />
              {sending
                ? 'Sending...'
                : hasSelection
                  ? `Send Invitations (${selectedFriends.size})`
                  : 'Send Invitations'}
            </button>}
            {onShareLink && <button type="button" className="btn-primary w-full" onClick={onShareLink}><Link2 size={18} />Share link</button>}
          </div>
        )}
      </div>
    </div>
  );
}
