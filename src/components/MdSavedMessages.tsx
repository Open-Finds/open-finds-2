import { useEffect, useState } from 'react';
import { BookmarkPlus, Check, ChevronDown, LayoutTemplate, Send, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Textarea } from './ui/textarea';
import { useAuth } from '../context/AuthContext';
import { MESSAGES_MAX, MESSAGE_MAX, useMdSettings } from '../lib/mdSettings';
import { shareOrCopy } from '../lib/invite';
import { getPlanPassword, type Plan } from '../lib/supabase';
import { savedMessageText } from '../lib/mdPlanShare';

/**
 * MD's Settings, tracker 34: share a plan as its link with your own message. An empty box above the link, your saved
 * messages below it (tap one to use it, or delete it), and Save to keep what you typed. A private plan's password goes in
 * by default, so friends can get in.
 */
export function MdSavedMessages({ plan, url, passwordPlanId, onLayouts, onClose }: {
  plan: Plan;
  url: string;
  /** Set for the host of a private plan. */
  passwordPlanId?: string;
  /** Opens your Quick Share layouts instead (tracker 34, when that's on too). */
  onLayouts?: () => void;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const { settings, update } = useMdSettings(session?.user.id);
  const [message, setMessage] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [withPassword, setWithPassword] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const isPrivate = plan.guests_can_invite === false;
  useEffect(() => {
    if (!passwordPlanId) return;
    let live = true;
    getPlanPassword(passwordPlanId).then(p => { if (live) setPassword(p); }, () => {});
    return () => { live = false; };
  }, [passwordPlanId]);

  const saved = settings.messages;
  const typed = message.trim();
  const already = saved.includes(typed);
  const save = () => {
    if (!typed || already || saved.length >= MESSAGES_MAX) return;
    void update({ ...settings, messages: [...saved, typed] });
    setNote('Saved to your messages.');
  };
  const remove = (text: string) => {
    void update({ ...settings, messages: saved.filter(m => m !== text) });
    setDeleting(null);
  };
  const text = savedMessageText(message, isPrivate && withPassword ? password : null, url);
  const send = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const result = await shareOrCopy(plan.title, savedMessageText(message, isPrivate && withPassword ? password : null, ''), url);
      if (result === 'copied') setNote('Copied. Paste it to your friends.');
    } catch { setError('Could not share. Try again.'); }
    finally { setBusy(false); }
  };

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">Quick Share</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{plan.title}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <label htmlFor="md-plan-message" className="text-label">Your message <span className="text-small font-normal text-muted-foreground">· optional</span></label>
        <Textarea id="md-plan-message" rows={3} maxLength={MESSAGE_MAX} value={message} disabled={busy} onChange={e => { setMessage(e.target.value); setNote(''); }} />
        <Button type="button" variant="ghost" size="sm" className="justify-self-end text-info" disabled={!typed || already || saved.length >= MESSAGES_MAX} onClick={save}>
          {already ? <Check aria-hidden="true" /> : <BookmarkPlus aria-hidden="true" />}{already ? 'Saved' : 'Save message'}
        </Button>
        <p aria-label="Link" className="break-all rounded-md bg-muted p-3 text-small">{url || 'Public sharing is unavailable.'}</p>
        {isPrivate && passwordPlanId && <label className="flex min-h-11 items-center gap-3 text-body">
          <Checkbox checked={withPassword} onCheckedChange={on => setWithPassword(on === true)} />
          {password ? `Include the password (${password})` : 'Include the password (none set yet)'}
        </label>}
      </div>
      <div className="grid gap-2">
        <Button type="button" variant="outline" className="justify-between" aria-expanded={listOpen} disabled={!saved.length} onClick={() => setListOpen(!listOpen)}>
          {saved.length ? `Saved messages (${saved.length})` : 'No saved messages yet'}<ChevronDown aria-hidden="true" />
        </Button>
        {listOpen && <ul className="grid max-h-60 gap-1 overflow-y-auto rounded-md border border-border p-1" aria-label="Saved messages">
          {saved.map(m => <li key={m} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
            {deleting === m ? <>
              <span className="min-w-0 px-2 text-small text-destructive-text">Delete this message?</span>
              <span className="flex shrink-0 gap-1">
                <Button type="button" size="sm" variant="ghost" onClick={() => setDeleting(null)}>Keep</Button>
                <Button type="button" size="sm" variant="destructive" onClick={() => remove(m)}>Delete</Button>
              </span>
            </> : <>
              <button type="button" className="min-h-11 min-w-0 rounded-md px-2 text-left text-small hover:bg-muted [overflow-wrap:anywhere]"
                onClick={() => { setMessage(m); setListOpen(false); }}>{m}</button>
              <Button type="button" size="icon" variant="ghost" aria-label={`Delete saved message: ${m}`} onClick={() => setDeleting(m)}><Trash2 aria-hidden="true" /></Button>
            </>}
          </li>)}
        </ul>}
      </div>
      <pre aria-label="Message preview" className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border p-3 font-sans text-small">{text}</pre>
      {note && <p role="status" className="text-small text-success">{note}</p>}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <button type="button" className="btn-primary" disabled={busy || !url} onClick={() => void send()}><Send size={17} aria-hidden />{busy ? 'Sharing…' : 'Quick Share'}</button>
      {onLayouts && <Button type="button" variant="ghost" onClick={onLayouts}><LayoutTemplate aria-hidden="true" />Use one of your layouts</Button>}
    </DialogContent>
  </Dialog>;
}
