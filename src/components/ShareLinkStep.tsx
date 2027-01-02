import { Link2 } from 'lucide-react';
import type { TwoStepShare } from '../lib/twoStepShare';

/**
 * Step two of a share, shown after the message has gone: the link opens by
 * itself on Android when the person comes back, and this button is there if
 * it didn't (or in a browser, which needs a tap for each share).
 */
export function ShareLinkStep({ share, className = '' }: { share: TwoStepShare; className?: string }) {
  if (share.stage === 'done') {
    return <p role="status" className={`text-small text-success ${className}`}>
      {share.copied ? 'Copied. Paste it to your friends.' : 'Sent.'}
    </p>;
  }
  if (share.stage !== 'link' && !share.error) return null;
  return <div className={`grid gap-2 ${className}`}>
    {share.error && <p role="alert" className="text-small text-destructive-text">{share.error}</p>}
    {share.stage === 'link' && <>
      <p className="text-small text-muted-foreground">Message sent. Now send the link so they get the preview card.</p>
      <button type="button" className="btn-primary w-full" onClick={() => void share.sendLink()}><Link2 size={18} />Send the link</button>
    </>}
  </div>;
}
