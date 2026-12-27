import { useRef, useState, type ReactNode } from 'react';
import { Camera } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { clearProfilePhoto, profilePhotoUrl, setProfilePhoto } from '../lib/profilePhoto';
import { cn } from '../lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** The person's photo, with their initial behind it for when there is none or it fails to load. */
export function ProfilePicture({ className }: { className?: string }) {
  const { session, displayName } = useAuth();
  const url = profilePhotoUrl(session?.user);
  return (
    <span className={cn('reference-avatar', className)} aria-hidden>
      <span>{(displayName?.trim() || '?').slice(0, 1).toUpperCase()}</span>
      {url && <img key={url} src={url} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />}
    </span>
  );
}

/**
 * Whatever is inside it opens a small window with the person's name, where they change their photo: a row at the top of
 * Settings and, until there is a photo, one on the You page. Nothing when signed out.
 */
export function ProfileButton({ label = 'Change your photo', className, children }: { label?: string; className?: string; children: ReactNode }) {
  const { session, displayName, username } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const user = session?.user;
  if (!user) return null;
  const photo = profilePhotoUrl(user);

  const run = async (change: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try { await change(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); } finally { setBusy(false); }
  };

  return <>
    <button type="button" aria-label={label} onClick={() => { setError(''); setOpen(true); }}
      className={cn('focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}>
      {children}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="items-center text-center sm:text-center">
          <ProfilePicture className="reference-avatar-large mx-auto mb-2" />
          <DialogTitle>{displayName?.trim() || 'Your profile'}</DialogTitle>
          <DialogDescription>{username ? `@${username}` : 'Your photo and details'}</DialogDescription>
        </DialogHeader>
        <input ref={picker} type="file" accept="image/*" hidden aria-label="Choose a profile photo" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void run(() => setProfilePhoto(user, file));
        }} />
        {error && <p role="alert" className="text-center text-small text-destructive-text">{error}</p>}
        <div className="grid gap-2">
          <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => picker.current?.click()}>
            <Camera size={17} aria-hidden />{busy ? 'Saving…' : photo ? 'Change photo' : 'Add a photo'}
          </button>
          {user.user_metadata?.profile_photo && <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => void run(() => clearProfilePhoto(user))}>Remove photo</button>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
