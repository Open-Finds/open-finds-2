import { useState } from 'react';
import { Link2, Send } from 'lucide-react';
import { allLayouts, renderLayout, type MdSettings } from '../lib/mdSettings';
import { shareTextOnly } from '../lib/invite';
import { planLayoutValues } from '../lib/mdPlanShare';
import type { Plan, Stop } from '../lib/supabase';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ShareMessageComposer } from './ShareMessageComposer';
import { SegmentedControl } from './ui/segmented-control';

/**
 * MD's Settings, tracker 34: Quick Share on a plan. The usual invite, or your own message in one of your Quick Share
 * layouts. The plan's link goes where {link} or {page} is.
 */
export function MdPlanShare({ plan, stops, url, settings, onShareUsual, onClose }: {
  plan: Plan;
  stops: Stop[];
  url: string;
  settings: MdSettings;
  onShareUsual: () => void;
  onClose: () => void;
}) {
  const layouts = allLayouts(settings);
  const [layoutId, setLayoutId] = useState(layouts[0].id);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const layout = layouts.find(l => l.id === layoutId) ?? layouts[0];
  const text = renderLayout(layout.template, { message, ...planLayoutValues(plan, stops, url) });
  const send = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const result = await shareTextOnly(plan.title, text);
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
      <button type="button" className="btn-outline" disabled={busy || !url} onClick={() => { onShareUsual(); onClose(); }}><Link2 size={17} aria-hidden />Share the usual invite</button>
      <div className="grid gap-3">
        <p className="text-label">Or a message in your layout</p>
        {layouts.length > 1 && (layouts.length <= 3
          ? <SegmentedControl ariaLabel="Layout" className="w-full [&>button]:px-2" value={layoutId} onChange={setLayoutId} options={layouts.map(l => ({ value: l.id, label: l.name }))} />
          : <select aria-label="Layout" className="ux-field w-full" value={layoutId} onChange={e => setLayoutId(e.target.value)}>{layouts.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>)}
        <ShareMessageComposer value={message} onChange={setMessage} disabled={busy} />
        <pre aria-label="Message preview" className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-sans text-small">{text}</pre>
        {note && <p role="status" className="text-small text-success">{note}</p>}
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
        <button type="button" className="btn-primary" disabled={busy || !text || !url} onClick={() => void send()}><Send size={17} aria-hidden />{busy ? 'Sharing…' : 'Send message'}</button>
      </div>
    </DialogContent>
  </Dialog>;
}
