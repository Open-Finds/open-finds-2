import { useEffect, useState, type ReactNode } from 'react';
import { FolderPlus, Send, Tag, Trash2, Shapes } from 'lucide-react';
import { addVenueToCollection, deleteSavedVenue, fetchCollections, updateSavedVenue, type Collection, type SavedVenue, type VenueType } from '../lib/supabase';
import { sendRecommendationMessage } from '../lib/aiSave';
import { TYPE_LABELS } from '../lib/partners';
import { manyVenuesMessage, withTag } from '../lib/mdManyVenues';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ShareMessageComposer } from './ShareMessageComposer';

type Step = 'menu' | 'share' | 'collection' | 'type' | 'tag' | 'delete';
const TYPES = Object.keys(TYPE_LABELS) as VenueType[];

/**
 * MD's Settings, tracker 30: what to do with the venues ticked on Saved venues. Quick Share them in one message, put them
 * in a collection, change their type, add a tag, or delete them. Only your own venues are changed or deleted.
 */
export function MdManyVenues({ venues: picked, myId, onClose, onChanged, onDeleted, onDone }: {
  venues: SavedVenue[]; myId?: string;
  onClose: () => void;
  onChanged: (updated: SavedVenue[]) => void;
  onDeleted: (ids: string[]) => void;
  /** After a change: the ticks are cleared. */
  onDone: () => void;
}) {
  // As they were when this opened: the list behind clears its ticks after a change.
  const [venues, setVenues] = useState(picked);
  const [step, setStep] = useState<Step>('menu');
  const [message, setMessage] = useState('');
  const [collections, setCollections] = useState<Collection[] | null>(null);
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const mine = venues.filter(v => v.user_id === myId);
  const others = venues.length - mine.length;
  useEffect(() => { if (step === 'collection' && !collections) fetchCollections().then(setCollections, () => setError("Couldn't load your collections.")); }, [step, collections]);

  const what = `${venues.length} ${venues.length === 1 ? 'venue' : 'venues'}`;
  const skipped = others ? ` ${others} ${others === 1 ? "isn't" : "aren't"} yours, so ${others === 1 ? 'it was' : 'they were'} left as ${others === 1 ? 'it is' : 'they are'}.` : '';

  /** Runs the change on each venue. Some failing doesn't stop the rest. */
  const each = async (list: SavedVenue[], change: (v: SavedVenue) => Promise<SavedVenue | void>, done: (count: number) => string) => {
    if (busy) return;
    setBusy(true); setError('');
    const results = await Promise.allSettled(list.map(change));
    const updated = results.flatMap(r => r.status === 'fulfilled' && r.value ? [r.value] : []);
    const failed = results.filter(r => r.status === 'rejected').length;
    if (updated.length) { onChanged(updated); setVenues(now => now.map(v => updated.find(u => u.id === v.id) ?? v)); }
    setBusy(false);
    if (failed) { setError(`${failed} couldn't be changed. Check your internet and try again.`); return; }
    setNote(done(list.length) + skipped); setStep('menu'); onDone();
  };

  const share = async () => {
    setBusy(true); setError('');
    try { if (await sendRecommendationMessage(manyVenuesMessage(message, venues)) === 'copied') setNote('Copied. Paste it to your friends.'); }
    catch { setError('Could not share. Try again.'); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true); setError('');
    const results = await Promise.allSettled(mine.map(v => deleteSavedVenue(v.id)));
    const gone = mine.filter((_, i) => results[i].status === 'fulfilled').map(v => v.id);
    setBusy(false);
    if (gone.length) onDeleted(gone);
    if (gone.length < mine.length) { setError(`${mine.length - gone.length} couldn't be deleted. Try again.`); return; }
    onDone(); onClose();
  };

  const option = (icon: ReactNode, label: string, next: Step, disabled = false) =>
    <button type="button" className="btn-outline justify-start" disabled={disabled || busy} onClick={() => { setError(''); setNote(''); setStep(next); }}>{icon}{label}</button>;

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">{step === 'share' ? 'Quick Share' : step === 'delete' ? 'Delete venues?' : what}</DialogTitle>
        <DialogDescription>{step === 'share' ? `Send ${what} in one message.` : step === 'delete' ? `${mine.length} ${mine.length === 1 ? 'venue' : 'venues'} will be deleted from your saved venues. This can't be undone.${others ? ` ${others} ${others === 1 ? "isn't" : "aren't"} yours and will stay.` : ''}` : 'What would you like to do with them?'}</DialogDescription>
      </DialogHeader>
      {note && <p role="status" className="text-small text-success">{note}</p>}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}

      {step === 'menu' && <div className="grid gap-2">
        {option(<Send size={17} aria-hidden />, 'Quick Share as one message', 'share')}
        {option(<FolderPlus size={17} aria-hidden />, 'Add to a collection', 'collection', !mine.length)}
        {option(<Shapes size={17} aria-hidden />, 'Change type', 'type', !mine.length)}
        {option(<Tag size={17} aria-hidden />, 'Add a tag', 'tag', !mine.length)}
        <button type="button" className="btn-ghost justify-start text-destructive-text" disabled={!mine.length || busy} onClick={() => { setError(''); setNote(''); setStep('delete'); }}><Trash2 size={17} aria-hidden />Delete</button>
        {!mine.length && <p className="text-small text-muted-foreground">None of these are yours, so you can only share them.</p>}
      </div>}

      {step === 'share' && <div className="grid gap-3">
        <ShareMessageComposer value={message} onChange={setMessage} disabled={busy} />
        <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-sans text-small">{manyVenuesMessage(message, venues)}</pre>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void share()}><Send size={17} aria-hidden />{busy ? 'Sharing…' : 'Share'}</button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => setStep('menu')}>Back</button>
      </div>}

      {step === 'collection' && <div className="grid gap-2">
        {!collections && !error && <p role="status" className="text-small text-muted-foreground">Loading your collections…</p>}
        {collections?.length === 0 && <p className="text-small text-muted-foreground">No collections yet. Make one on Saved venues first.</p>}
        {collections?.map(c => <button key={c.id} type="button" className="btn-outline justify-start" disabled={busy}
          onClick={() => void each(mine, v => addVenueToCollection(c.id, v.id), n => `${n} added to ${c.name}.`)}>{c.name}</button>)}
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => setStep('menu')}>Back</button>
      </div>}

      {step === 'type' && <div className="grid grid-cols-2 gap-2">
        {TYPES.map(type => <button key={type} type="button" className="btn-outline" disabled={busy}
          onClick={() => void each(mine, v => v.type === type ? Promise.resolve(v) : updateSavedVenue(v.id, { type }), n => `${n} changed to ${TYPE_LABELS[type]}.`)}>{TYPE_LABELS[type]}</button>)}
        <button type="button" className="btn-ghost col-span-2" disabled={busy} onClick={() => setStep('menu')}>Back</button>
      </div>}

      {step === 'tag' && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); const t = tag.trim(); if (t) void each(mine, v => updateSavedVenue(v.id, { tags: withTag(v.tags, t) }), n => `"${t}" added to ${n}.`).then(() => setTag('')); }}>
        <label className="text-label" htmlFor="md-many-tag">Tag</label>
        <input id="md-many-tag" className="ux-field w-full" value={tag} maxLength={40} autoComplete="off" placeholder="e.g. date night" onChange={e => setTag(e.target.value)} />
        <button type="submit" className="btn-primary" disabled={busy || !tag.trim()}>{busy ? 'Adding…' : 'Add tag'}</button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => setStep('menu')}>Back</button>
      </form>}

      {step === 'delete' && <div className="grid gap-2">
        <button type="button" className="btn-destructive" disabled={busy} onClick={() => void remove()}><Trash2 size={17} aria-hidden />{busy ? 'Deleting…' : `Delete ${mine.length}`}</button>
        <button type="button" className="btn-outline" disabled={busy} onClick={() => setStep('menu')}>Keep them</button>
      </div>}
    </DialogContent>
  </Dialog>;
}
