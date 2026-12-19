import { useState } from 'react';
import { Copy, Eye, EyeOff } from 'lucide-react';
import { getPlanPassword } from '../lib/supabase';
import { copyToClipboard } from '../lib/invite';

/**
 * MD's Settings, tracker 26: the host of a private event can see its password again, in case it was forgotten.
 * Only the host is shown this; the database only gives the password to the host anyway.
 */
export function MdShowPassword({ planId, onSetOne }: { planId: string; onSetOne: () => void }) {
  const [password, setPassword] = useState<string | null | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const show = async () => {
    if (shown) { setShown(false); return; }
    setError(''); setCopied(false);
    try { setPassword(await getPlanPassword(planId)); setShown(true); }
    catch { setError("Couldn't get the password. Check your internet and try again."); }
  };
  const copy = async () => { if (password && await copyToClipboard(password)) setCopied(true); };
  return <div className="mt-3 rounded-lg border border-border bg-card p-3">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-outline btn-sm min-h-11" aria-expanded={shown} onClick={() => void show()}>
        {shown ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}{shown ? 'Hide password' : 'Show password'}
      </button>
      {shown && password && <>
        <span className="min-w-0 break-all font-semibold text-foreground" aria-label="Event password">{password}</span>
        <button type="button" className="btn-ghost size-11 shrink-0 p-0 text-info" aria-label="Copy password" onClick={() => void copy()}><Copy size={16} /></button>
      </>}
    </div>
    {shown && !password && <p className="mt-2 text-small text-muted-foreground">No password yet. <button type="button" className="text-info underline" onClick={onSetOne}>Set one</button></p>}
    {copied && <p role="status" className="mt-2 text-small text-success">Copied.</p>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </div>;
}
