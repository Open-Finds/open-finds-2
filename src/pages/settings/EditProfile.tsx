import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { FullPage } from '../../components/FullPage';
import { LeaveDialog } from '../../components/LeaveDialog';
import { ProfileButton, ProfilePicture } from '../../components/ProfileButton';
import { SavingButton } from '../../components/DrawnTick';
import { Input } from '../../components/ui/input';
import { useAuth } from '../../context/AuthContext';
import { readCached, writeCached } from '../../lib/cache';
import { ABOUT_MAX, fetchProfilePage, NO_PAGE, saveProfilePage, type ProfilePage } from '../../lib/profilePage';
import { checkUsernameAvailable, upsertProfile } from '../../lib/supabase';
import { useJustDone } from '../../lib/useJustDone';

const TAKEN = 'That username is already taken.';
/** Photo, name, a line about me (founder, 2 Jan 2027) and username, with one Save. The username is checked while it is typed, and again when it is saved. */
export function EditProfile({ onBack }: { onBack: () => void }) {
  const { displayName, username, refreshProfile, session } = useAuth(), me = session?.user.id;
  const [was, setWas] = useState(() => readCached<ProfilePage>('you:page')?.bio ?? ''), [about, setAbout] = useState<string | null>(null), bio = about ?? was;
  const [name, setName] = useState(displayName ?? ''), [user, setUser] = useState(username ?? '');
  const [free, setFree] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<{ of: 'name' | 'user' | 'save'; text: string } | null>(null), [saved, saySaved, clearSaved] = useJustDone();
  const changed = name.trim() !== (displayName ?? '').trim() || user !== (username ?? '') || bio.trim() !== was, wanted = useRef('');
  useEffect(() => { if (me) fetchProfilePage(me).then((now) => setWas(now?.bio ?? ''), () => {}); }, [me]);
  useEffect(() => {
    wanted.current = user; setFree(null);
    if (!user || user === username) return;
    const timer = window.setTimeout(() => { checkUsernameAvailable(user).then((yes) => { if (wanted.current === user) setFree(yes); }, () => {}); }, 400);
    return () => window.clearTimeout(timer);
  }, [user, username]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) { setProblem({ of: 'name', text: 'Add your name.' }); return; }
    if (!user) { setProblem({ of: 'user', text: 'Choose a username.' }); return; }
    setBusy(true); setProblem(null);
    try {
      if (user !== username && !await checkUsernameAvailable(user)) { setFree(false); setProblem({ of: 'user', text: TAKEN }); return; }
      await upsertProfile(name.trim(), user);
      await refreshProfile();
      if (me && bio.trim() !== was) {
        await saveProfilePage(me, { bio });
        writeCached('you:page', { ...(readCached<ProfilePage>('you:page') ?? NO_PAGE), bio: bio.trim() }); setWas(bio.trim()); setAbout(null);
      }
      saySaved();
    } catch (err) {
      // The database has the last word on a username two people chose at once.
      const taken = (err as { code?: string })?.code === '23505';
      setProblem(taken ? { of: 'user', text: TAKEN } : { of: 'save', text: 'That could not be saved. Check your connection and try again.' });
    } finally { setBusy(false); }
  };
  const wrong = problem?.of === 'user' ? problem.text : free === false ? TAKEN : '';
  return <FullPage title="Edit profile" onBack={() => changed ? setLeaving(true) : onBack()}>
    <ProfileButton className="mt-4 flex w-full items-center gap-4 rounded-lg text-left"><ProfilePicture className="!size-20 text-title" /><span className="text-label text-info">Change photo</span></ProfileButton>
    <form onSubmit={(e) => void save(e)} noValidate className="mt-6 grid gap-5">
      <div><label htmlFor="profile-name" className="text-label">Name</label>
        <Input id="profile-name" className="mt-2" value={name} maxLength={80} autoComplete="name" onChange={(e) => { setName(e.target.value); setProblem(null); clearSaved(); }} aria-invalid={problem?.of === 'name'} aria-describedby={problem?.of === 'name' ? 'profile-name-problem' : undefined} />
        {problem?.of === 'name' && <p id="profile-name-problem" role="alert" className="mt-1 text-small text-destructive-text">{problem.text}</p>}</div>
      <div><label htmlFor="profile-about" className="text-label">About you</label>
        <Input id="profile-about" className="mt-2" value={bio} maxLength={ABOUT_MAX} autoComplete="off" placeholder="Ramen, beaches and anything with a view" onChange={(e) => { setAbout(e.target.value); setProblem(null); clearSaved(); }} aria-describedby="profile-about-help" />
        <p id="profile-about-help" className="mt-1 text-small text-muted-foreground">One line, which only your friends see.</p></div>
      <div><label htmlFor="profile-username" className="text-label">Username</label>
        <div className="relative mt-2"><span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
          <Input id="profile-username" className="pl-8 pr-10" value={user} maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setUser(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()); setProblem(null); clearSaved(); }} aria-invalid={!!wrong} aria-describedby="profile-username-help" />
          {free !== null && <span aria-hidden className={`absolute right-3 top-1/2 -translate-y-1/2 ${free ? 'text-success' : 'text-destructive-text'}`}>{free ? <Check size={18} /> : <X size={18} />}</span>}</div>
        <p id="profile-username-help" role="status" className={`mt-1 text-small ${wrong ? 'text-destructive-text' : 'text-muted-foreground'}`}>{wrong || (free ? 'That one is free.' : 'Friends can find you by it.')}</p></div>
      {problem?.of === 'save' && <p role="alert" className="text-small text-destructive-text">{problem.text}</p>}
      <SavingButton type="submit" busy={busy} done={saved} disabled={!changed && !saved}>Save</SavingButton>
    </form>
    <LeaveDialog open={leaving} onStay={() => setLeaving(false)} onLeave={onBack} />
  </FullPage>;
}
