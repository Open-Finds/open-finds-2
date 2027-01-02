import { useState, type FormEvent } from 'react';
import { DeleteAccountPage } from '../../components/DeleteAccountPage';
import { FullPage } from '../../components/FullPage';
import { SavingButton } from '../../components/DrawnTick';
import { Input } from '../../components/ui/input';
import { useAuth } from '../../context/AuthContext';
import { DELETE_ACCOUNT } from '../../lib/features';
import { MIN_PASSWORD_LENGTH } from '../../lib/password';
import { updateUserEmail, updateUserPassword } from '../../lib/supabase';
import { useJustDone } from '../../lib/useJustDone';

const NAMES: Record<string, string> = { google: 'Google', facebook: 'Facebook' };
/** How somebody signs in: with a password of their own here, or only through Google or Facebook, where there is no password to change. */
export function signsInWith(user: { app_metadata?: { provider?: string; providers?: string[] } } | undefined): { password: boolean; through: string } {
  const all = user?.app_metadata?.providers ?? [user?.app_metadata?.provider ?? 'email'];
  const other = all.find((p) => p !== 'email');
  return { password: all.includes('email'), through: other ? NAMES[other] ?? other : '' };
}

/** Email, password and, last and quiet, deleting the account. */
export function LoginSecurity({ onBack }: { onBack: () => void }) {
  const { session } = useAuth(), now = session?.user.email ?? '', { password: hasPassword, through } = signsInWith(session?.user);
  const [email, setEmail] = useState(now), [emailBusy, setEmailBusy] = useState(false), [emailProblem, setEmailProblem] = useState(''), [sent, setSent] = useState('');
  const [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [saved, saySaved, clearSaved] = useJustDone(), [deleting, setDeleting] = useState(false);
  const saveEmail = async (e: FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) { setEmailProblem('Enter a full email address.'); return; }
    setEmailBusy(true); setEmailProblem(''); setSent('');
    try { await updateUserEmail(to); setSent(to); } catch (err) { setEmailProblem(err instanceof Error && err.message ? err.message : 'That could not be saved. Try again.'); } finally { setEmailBusy(false); }
  };
  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) { setProblem(`Use at least ${MIN_PASSWORD_LENGTH} characters.`); return; }
    setBusy(true); setProblem('');
    try { await updateUserPassword(password); setPassword(''); saySaved(); } catch (err) { setProblem(err instanceof Error && err.message ? err.message : 'That could not be saved. Try again.'); } finally { setBusy(false); }
  };
  return <FullPage title="Login and security" onBack={onBack}>
    {hasPassword ? <>
      <form onSubmit={(e) => void saveEmail(e)} noValidate className="mt-4">
        <label htmlFor="account-email" className="text-label">Email</label>
        <Input id="account-email" type="email" className="mt-2" value={email} autoComplete="email" autoCapitalize="none" spellCheck={false} onChange={(e) => { setEmail(e.target.value); setEmailProblem(''); setSent(''); }} aria-invalid={!!emailProblem} aria-describedby="account-email-help" />
        <p id="account-email-help" role={emailProblem ? 'alert' : 'status'} className={`mt-1 text-small ${emailProblem ? 'text-destructive-text' : 'text-muted-foreground'}`}>{emailProblem || (sent ? `Open the link we sent to ${sent} to finish. Until then your email stays ${now}.` : 'We send a link to the new address before it changes.')}</p>
        <SavingButton type="submit" className="btn-ai-soft mt-3 w-full" busy={emailBusy} disabled={email.trim() === now || !!sent}>{sent ? 'Link sent' : 'Change email'}</SavingButton>
      </form>
      <form onSubmit={(e) => void savePassword(e)} noValidate className="mt-8">
        <label htmlFor="account-password" className="text-label">New password</label>
        <Input id="account-password" type="password" className="mt-2" value={password} autoComplete="new-password" onChange={(e) => { setPassword(e.target.value); setProblem(''); clearSaved(); }} aria-invalid={!!problem} aria-describedby="account-password-help" />
        <p id="account-password-help" role={problem ? 'alert' : undefined} className={`mt-1 text-small ${problem ? 'text-destructive-text' : 'text-muted-foreground'}`}>{problem || `At least ${MIN_PASSWORD_LENGTH} characters. You can always sign in with a code from your email instead.`}</p>
        <SavingButton type="submit" className="btn-ai-soft mt-3 w-full" busy={busy} done={saved} doneWords="Password changed" disabled={!password && !saved}>Change password</SavingButton>
      </form></>
      : <section className="mt-4"><h3 className="text-label">You sign in with {through}</h3><p className="mt-1 text-body [overflow-wrap:anywhere]">{now}</p>
        <p className="mt-2 text-small text-muted-foreground">Your email and password are looked after by {through}. Change them in your {through} account.</p></section>}
    {hasPassword && through && <p className="mt-6 text-small text-muted-foreground">You can also sign in with {through}.</p>}
    {DELETE_ACCOUNT && <button type="button" className="mt-10 min-h-11 text-label text-destructive-text" onClick={() => setDeleting(true)}>Delete my account</button>}
    {deleting && session && <DeleteAccountPage userId={session.user.id} onBack={() => setDeleting(false)} />}
  </FullPage>;
}
