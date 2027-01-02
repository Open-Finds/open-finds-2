import { useState } from 'react';
import { Settings, UserPlus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { readCached, writeCached } from '../lib/cache';
import { profilePhotoUrl } from '../lib/profilePhoto';
import { useFriends } from '../lib/useFriends';
import { Faces } from './Face';
import { FriendsButton } from './FriendsButton';
import { ProfileButton, ProfilePicture } from './ProfileButton';
import { PageTabs } from './ui/page-tabs';

export type YouSide = 'places' | 'albums';
const NO_PHOTO = 'you:no-photo';

type Friends = { list: ReturnType<typeof useFriends>; open: boolean; onOpen: (open: boolean) => void };
const tile = 'flex min-h-16 min-w-0 items-center gap-2.5 rounded-lg bg-muted px-2.5 py-2 text-left';

/** My friends, with their faces and any request, which opens the list (founder, 2 Jan 2027). */
function FriendsTile(at: Friends) {
  const { friends, loading, failed } = at.list, mine = friends.filter((f) => f.status === 'accepted'), asking = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const title = mine.length ? `${mine.length} ${mine.length === 1 ? 'friend' : 'friends'}` : loading || failed ? 'Friends' : 'Add friends';
  const line = asking ? `${asking} ${asking === 1 ? 'request' : 'requests'}` : mine.length ? 'See or add' : loading || failed ? '' : 'None yet';
  return <FriendsButton {...at}><button type="button" className={tile} aria-label={[title, line].filter(Boolean).join(', ')} onClick={() => at.onOpen(true)}>
    {mine.length ? <Faces people={mine.map((f) => ({ id: f.user_id, name: f.display_name }))} size={32} most={2} count={false} /> : <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-ai-soft text-ai"><UserPlus size={20} /></span>}
    <span className="min-w-0"><span className="block truncate text-label">{title}</span>{line && <span className={`block truncate text-small ${asking ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}>{line}</span>}</span></button></FriendsButton>;
}
function OwnFriends() {
  const list = useFriends(), [open, setOpen] = useState(false);
  return <FriendsTile list={list} open={open} onOpen={setOpen} />;
}

/** The top of You, the same on both sides: everything that is mine, with its sides as small words (founder, 27 Dec 2026). The bell sits to its right. Under it, two tiles with words, me and my friends, instead of two small round icons (founder, 2 Jan 2027). */
export function YouHead({ side, onSide, onSettings, friends }: { side: YouSide; onSide: (side: YouSide) => void; onSettings: () => void; /** When the page itself opens the friends list too. */ friends?: Friends }) {
  const { session, displayName } = useAuth(), [asked, setAsked] = useState(() => !!readCached<boolean>(NO_PHOTO));
  return <>
    <header className="page-head page-head-bell !gap-2"><h1 className="sr-only">You</h1>
      <div className="mr-auto min-w-0"><PageTabs label="You" value={side} onChange={onSide} options={[{ value: 'albums', label: 'Albums' }, { value: 'places', label: 'Places' }]} /></div>
    </header>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" aria-label="Settings" onClick={onSettings} className={tile}><ProfilePicture className="size-10 shrink-0 text-label" />
        <span className="min-w-0"><span className="block truncate text-label">{displayName?.trim() || 'You'}</span><span className="flex items-center gap-1 text-small text-muted-foreground"><Settings size={14} className="shrink-0" aria-hidden />Settings</span></span></button>
      {friends ? <FriendsTile {...friends} /> : <OwnFriends />}
    </div>
    {/* Asked once: their picture is the button of this page. */}
    {session && !profilePhotoUrl(session.user) && !asked && <div className="relative mt-3">
      <ProfileButton label="Add your photo" className="flex min-h-14 w-full items-center gap-3 rounded-lg bg-muted py-2 pl-3 pr-12 text-left">
        <ProfilePicture className="size-9 text-label" /><span className="min-w-0"><span className="block text-label">Add your photo</span><span className="block text-small text-muted-foreground">It becomes your button in the menu</span></span></ProfileButton>
      <button type="button" aria-label="Not now" onClick={() => { writeCached(NO_PHOTO, true); setAsked(true); }} className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground"><X size={17} aria-hidden /></button>
    </div>}
  </>;
}
