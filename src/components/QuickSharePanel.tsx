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
 * Quick Share for one venue: the message (written while AI Save was working, or here), the preview card, then two steps:
 * the message goes on its own, then the link, so the other app shows it as a preview card. Used by the link and screenshot sheets.
 */
export function QuickSharePanel({ venue, message, onMessage, onBack }: {
  venue: SharedVenue;
  message: string;
  onMessage: (value: string) => void;
  onBack: () => void;
}) {
  const [shareUrl, setShareUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [messageSent, setMessageSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  /** The message with the venue chips filled in from the verified details. */
  const outgoing = resolveMessage(message, venue);

  const sendMessage = async () => {
    if (!outgoing || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await sendRecommendationMessage(outgoing);
      if (result !== 'cancelled') setMessageSent(true);
    } catch {
      setError('Could not send the message. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const sendLink = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const url = shareUrl || await publishVenue(venue, undefined, { unverified: !isVerified(venue) });
      setShareUrl(url);
      const result = await sendRecommendationLink(url, cleanVenueName(venue.name));
      if (result === 'copied') setCopied(true);
    } catch {
      setError('Could not share this venue. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return <>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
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
      {outgoing && <Button variant="outline" disabled={busy} onClick={() => void sendMessage()}>
        {messageSent ? 'Message sent. Send again' : '1. Send message'}
      </Button>}
      <Button disabled={busy || !shareRecommendationOrigin()} onClick={() => void sendLink()}>
        {copied ? 'Link copied' : outgoing ? '2. Send link' : 'Send link'}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={onBack}>Back</Button>
    </div>
  </>;
}
