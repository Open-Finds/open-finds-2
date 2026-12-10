import { useState } from 'react';
import { Button } from './ui/button';
import { ShareMessageComposer } from './ShareMessageComposer';
import { publishVenue, shareRecommendationOrigin, type SharedVenue } from '../lib/aiSave';
import { useTwoStepShare } from '../lib/twoStepShare';
import { ShareLinkStep } from './ShareLinkStep';
import { cleanVenueName, fallbackImage } from '../lib/publicRecommendation.js';
import { resolveMessage } from '../lib/shareMessage';

const isVerified = (venue: { lat?: number | null; lon?: number | null }) => venue.lat != null && venue.lon != null;

/** What the person sharing is told when Google has not confirmed the address. The friend sees it on the venue page, not in the chat. */
const unverifiedShareLine = 'Address not verified. Your friend will be told to check it before they go.';

/**
 * Quick Share for one venue: the message (written while AI Save was working, or here), the preview card, then
 * one Share tap sends the message with the link, so the other app shows a preview card. Used by the link and screenshot sheets.
 */
export function QuickSharePanel({ venue, message, onMessage, onBack }: {
  venue: SharedVenue;
  message: string;
  onMessage: (value: string) => void;
  onBack: () => void;
}) {
  const [shareUrl, setShareUrl] = useState('');
  const share = useTwoStepShare({ together: true });
  const busy = share.stage === 'busy';
  /** The message with the venue chips filled in from the verified details. */
  const outgoing = resolveMessage(message, venue);

  // The message and the link go as one message. Sent apart, the link's share menu often never opened and it was lost.
  const send = () => void share.start({
    title: cleanVenueName(venue.name),
    text: outgoing,
    url: async () => {
      const url = shareUrl || await publishVenue(venue, undefined, { unverified: !isVerified(venue) });
      setShareUrl(url);
      return url;
    },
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
      {share.stage !== 'link' && <Button disabled={busy || !shareRecommendationOrigin()} onClick={send}>
        {share.stage === 'done' ? 'Share again' : 'Share'}
      </Button>}
      <ShareLinkStep share={share} />
      <Button variant="ghost" disabled={busy} onClick={onBack}>Back</Button>
    </div>
  </>;
}
