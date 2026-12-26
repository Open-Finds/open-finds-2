import { useState } from 'react';
import { Button } from './ui/button';
import { AiSavePhoto } from './AiSavePhoto';
import { publishVenue, sendRecommendationLink, shareRecommendationOrigin, type SharedVenue } from '../lib/aiSave';
import { cleanVenueName } from '../lib/publicRecommendation.js';
import type { SavedVenue } from '../lib/supabase';

const isVerified = (venue: { lat?: number | null; lon?: number | null }) => venue.lat != null && venue.lon != null;

/** What the person sharing is told when Google has not confirmed the address. The friend sees it on the venue page, not in the chat. */
const unverifiedShareLine = 'Address not verified. Your friend will be told to check it before they go.';

/**
 * Quick Share for one venue: its card, and one button that sends the link by itself, so chat apps show a preview instead
 * of a web address. The message box was dropped (founder, 22 Dec 2026). The window stays open until the person closes it;
 * a list of venues passes `onShared` to go back to the list, ready to share the next one.
 */
export function QuickSharePanel({ venue, saved, onBack, onShared }: {
  venue: SharedVenue;
  saved?: SavedVenue;
  onBack: () => void;
  onShared?: () => void;
}) {
  const [shareUrl, setShareUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const shareVenue = async () => {
    setBusy(true); setCopied(false); setError('');
    let sent: 'shared' | 'copied' | 'cancelled' | undefined;
    try {
      const url = shareUrl || await publishVenue(venue, undefined, { unverified: !isVerified(venue) });
      setShareUrl(url);
      sent = await sendRecommendationLink(url, cleanVenueName(venue.name));
      setCopied(sent === 'copied');
    } catch {
      setError('Could not share. Try again.');
    } finally {
      setBusy(false);
    }
    // Copied stays here: they still need to be told to paste it.
    if (sent === 'shared') onShared?.();
  };

  return <>
    <div className="flex items-center gap-3 rounded-xl border bg-muted p-3">
      <AiSavePhoto venue={venue} saved={saved} className="bg-card" />
      <div className="min-w-0">
        <p className="break-words text-lg font-semibold">{cleanVenueName(venue.name)}</p>
        <p className="break-words text-sm text-muted-foreground">{venue.address}</p>
        {!isVerified(venue) && <p className="text-xs text-muted-foreground">{unverifiedShareLine}</p>}
        <p className="text-xs text-muted-foreground">The Unsaved</p>
      </div>
    </div>
    <div className="grid gap-2">
      <Button variant="ai-outline" disabled={busy || !shareRecommendationOrigin()} onClick={() => void shareVenue()}>Share venue</Button>
      {copied && <p role="status" className="text-small text-success">Copied. Paste it to your friends.</p>}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <Button variant="ghost" disabled={busy} onClick={onBack}>Back</Button>
    </div>
  </>;
}
