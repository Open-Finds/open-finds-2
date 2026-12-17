import { useState } from 'react';
import { Button } from './ui/button';
import { ShareMessageComposer } from './ShareMessageComposer';
import { publishVenue, sendRecommendationLink, sendRecommendationMessage, shareRecommendationOrigin, type SharedVenue } from '../lib/aiSave';
import { cleanVenueName, fallbackImage } from '../lib/publicRecommendation.js';
import { resolveMessage } from '../lib/shareMessage';

const isVerified = (venue: { lat?: number | null; lon?: number | null }) => venue.lat != null && venue.lon != null;

/** What the person sharing is told when Google has not confirmed the address. The friend sees it on the venue page, not in the chat. */
const unverifiedShareLine = 'Address not verified. Your friend will be told to check it before they go.';

/**
 * Quick Share for one venue, with a button each for the message and the link (founder, 11 Dec). Chat apps hide the web
 * address only when the link is sent by itself, so the two are never joined. The window stays open until the person
 * closes it, and either button can be used again. Used by the link and screenshot sheets.
 */
export function QuickSharePanel({ venue, message, onMessage, onBack }: {
  venue: SharedVenue;
  message: string;
  onMessage: (value: string) => void;
  onBack: () => void;
}) {
  const [shareUrl, setShareUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  /** The message with the venue chips filled in from the verified details. */
  const outgoing = resolveMessage(message, venue);

  const run = async (send: () => Promise<'shared' | 'copied' | 'cancelled'>) => {
    setBusy(true); setCopied(false); setError('');
    try {
      setCopied(await send() === 'copied');
    } catch {
      setError('Could not share. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const shareVenue = () => void run(async () => {
    const url = shareUrl || await publishVenue(venue, undefined, { unverified: !isVerified(venue) });
    setShareUrl(url);
    return sendRecommendationLink(url, cleanVenueName(venue.name));
  });

  return <>
    <ShareMessageComposer value={message} onChange={onMessage} disabled={busy} />
    <div className="flex items-center gap-3 rounded-xl border bg-muted p-3">
      <img className="size-14 shrink-0 rounded-lg" src={fallbackImage} alt="" />
      <div className="min-w-0">
        <p className="break-words text-lg font-semibold">{cleanVenueName(venue.name)}</p>
        <p className="break-words text-sm text-muted-foreground">{venue.address}</p>
        {!isVerified(venue) && <p className="text-xs text-muted-foreground">{unverifiedShareLine}</p>}
        <p className="text-xs text-muted-foreground">The Unsaved</p>
      </div>
    </div>
    <div className="grid gap-2">
      <Button variant="outline" disabled={busy || !outgoing} onClick={() => void run(() => sendRecommendationMessage(outgoing))}>Send message</Button>
      <Button disabled={busy || !shareRecommendationOrigin()} onClick={shareVenue}>Share venue</Button>
      {copied && <p role="status" className="text-small text-success">Copied. Paste it to your friends.</p>}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <Button variant="ghost" disabled={busy} onClick={onBack}>Back</Button>
    </div>
  </>;
}
