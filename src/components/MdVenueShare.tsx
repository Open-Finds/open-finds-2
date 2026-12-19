import { useState } from 'react';
import { Link2, Send } from 'lucide-react';
import { allLayouts, renderLayout, type MdSettings } from '../lib/mdSettings';
import { sendRecommendationMessage } from '../lib/aiSave';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ShareMessageComposer } from './ShareMessageComposer';
import { SegmentedControl } from './ui/segmented-control';

/**
 * MD's Settings, tracker 31: Share on a venue's page. The usual link by itself, or one of your Quick Share layouts with
 * your own message. {page} in a layout is the venue's link in the app; {link} is the post it was saved from.
 */
export function MdVenueShare({ venue, page, settings, onShareLink, onClose }: {
  venue: { name: string; address: string; link?: string | null };
  page: string;
  settings: MdSettings;
  onShareLink: () => void;
  onClose: () => void;
}) {
  const layouts = allLayouts(settings);
  const [layoutId, setLayoutId] = useState(layouts[0].id);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const layout = layouts.find(l => l.id === layoutId) ?? layouts[0];
  // The default layout has no {page}, so the venue's link in the app goes where the post link would, when there's no post.
  const text = renderLayout(layout.template, { message, name: venue.name, address: venue.address, link: venue.link || (layout.template.includes('{page}') ? '' : page), page });
  const send = async () => {
    setBusy(true); setError(''); setNote('');
    try { if (await sendRecommendationMessage(text) === 'copied') setNote('Copied. Paste it to your friends.'); }
    catch { setError('Could not share. Try again.'); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">Share</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{venue.name}</DialogDescription>
      </DialogHeader>
      <button type="button" className="btn-outline" disabled={busy} onClick={() => { onShareLink(); onClose(); }}><Link2 size={17} aria-hidden />Share the usual link</button>
      <div className="grid gap-3">
        <p className="text-label">Or a message in your layout</p>
        {layouts.length > 1 && (layouts.length <= 3
          ? <SegmentedControl ariaLabel="Layout" className="w-full [&>button]:px-2" value={layoutId} onChange={setLayoutId} options={layouts.map(l => ({ value: l.id, label: l.name }))} />
          : <select aria-label="Layout" className="ux-field w-full" value={layoutId} onChange={e => setLayoutId(e.target.value)}>{layouts.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>)}
        <ShareMessageComposer value={message} onChange={setMessage} disabled={busy} />
        <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-sans text-small">{text}</pre>
        {note && <p role="status" className="text-small text-success">{note}</p>}
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
        <button type="button" className="btn-primary" disabled={busy || !text} onClick={() => void send()}><Send size={17} aria-hidden />{busy ? 'Sharing…' : 'Send message'}</button>
      </div>
    </DialogContent>
  </Dialog>;
}
