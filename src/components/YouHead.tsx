import { useState, type ReactNode } from 'react';
import { Settings, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { readCached, writeCached } from '../lib/cache';
import { profilePhotoUrl } from '../lib/profilePhoto';
import { useFriends } from '../lib/useFriends';
import { FriendsButton } from './FriendsButton';
import { ProfileButton, ProfilePicture } from './ProfileButton';
import { PageTabs } from './ui/page-tabs';

export type YouSide = 'places' | 'albums';
const SIDE = 'you:side', NO_PHOTO = 'you:no-photo';
/** The side they were on last, or Places the first time. */
export const lastSide = (): YouSide => readCached<YouSide>(SIDE) === 'albums' ? 'albums' : 'places';
export const keepSide = (side: YouSide) => writeCached(SIDE, side);

function OwnFriends() {
  const list = useFriends(), [open, setOpen] = useState(false);
  return <FriendsButton list={list} open={open} onOpen={setOpen} />;
}

/** The top of You, the same on both sides: everything that is mine, with its sides as small words (founder, 27 Dec 2026). The bell sits to its right. */
export function YouHead({ side, onSide, onSettings, friends }: { side: YouSide; onSide: (side: YouSide) => void; onSettings: () => void; /** The friends button, when the page itself opens it too. */ friends?: ReactNode }) {
  const { session } = useAuth(), [asked, setAsked] = useState(() => !!readCached<boolean>(NO_PHOTO));
  return <>
    <header className="page-head page-head-bell !gap-2"><h1 className="sr-only">You</h1>
      <div className="mr-auto min-w-0"><PageTabs label="You" value={side} onChange={onSide} options={[{ value: 'places', label: 'Places' }, { value: 'albums', label: 'Albums' }]} /></div>
      <button type="button" aria-label="Settings" onClick={onSettings} className="reference-bell shrink-0 border border-border"><Settings size={21} aria-hidden /></button>
      {friends ?? <OwnFriends />}
    </header>
    {/* Asked once: their picture is the button of this page. */}
    {session && !profilePhotoUrl(session.user) && !asked && <div className="relative mt-3">
      <ProfileButton label="Add your photo" className="flex min-h-14 w-full items-center gap-3 rounded-lg bg-muted py-2 pl-3 pr-12 text-left">
        <ProfilePicture className="size-9 text-label" /><span className="min-w-0"><span className="block text-label">Add your photo</span><span className="block text-small text-muted-foreground">It becomes your button in the menu</span></span></ProfileButton>
      <button type="button" aria-label="Not now" onClick={() => { writeCached(NO_PHOTO, true); setAsked(true); }} className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground"><X size={17} aria-hidden /></button>
    </div>}
  </>;
}
