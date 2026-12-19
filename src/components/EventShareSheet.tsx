import { useState } from 'react';
import { UserPlus, Copy, MoreHorizontal, Check } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ShareOnSocialDialog } from './ShareOnSocial';
import { InviteFriendsModal } from './InviteFriendsModal';
import { buildInviteMessage, getShareUrl, copyToClipboard } from '../lib/invite';
import { useTwoStepShare } from '../lib/twoStepShare';
import { ShareLinkStep } from './ShareLinkStep';
import { eventStart, isAllDay } from '../lib/allDay';
import { NO_DATE_LABEL, isUndecided } from '../lib/noDate';
import type { Plan, Stop } from '../lib/supabase';
import type { MdSettings } from '../lib/mdSettings';
import { MdPlanShare } from './MdPlanShare';
import { MdSavedMessages } from './MdSavedMessages';

export function EventShareSheet({ plan, stops, open, onClose, allowInvite = true, noMessage = false, layouts, savedMessages = false, passwordPlanId }: {
  /** MD's Settings, tracker 34: the link with your own or a saved message. */
  savedMessages?: boolean;
  /** The host of a private plan: its password can go in the message. */
  passwordPlanId?: string; plan: Plan; stops: Stop[]; open: boolean; onClose: () => void;
  /** In-app invites need an account; guests without one share the link only. */
  allowInvite?: boolean;
  /** MD's Settings, tracker 33: the link alone, without the app's invite message. */
  noMessage?: boolean;
  /** MD's Settings, tracker 34: Quick Share offers these layouts too. */
  layouts?: MdSettings }) {
  const [custom, setCustom] = useState(false);
  const [messages, setMessages] = useState(false);
  const [invite, setInvite] = useState(false);
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const url = plan.canceled ? '' : getShareUrl(plan.id);
  const allDay = isAllDay(plan, stops);
  const message = noMessage ? '' : buildInviteMessage(plan, { time: allDay ? null : eventStart(plan, stops) });
  const quick = useTwoStepShare({ together: true });
  const copy = async () => { if (!url) return; if (await copyToClipboard(url)) setCopied(true); else setError('Clipboard access failed. Select and copy the link below.'); };
  return <><Dialog open={open && !invite && !more && !custom && !messages} onOpenChange={(value) => !value && onClose()}><DialogContent><div className="min-w-0"><DialogHeader><DialogTitle>Share your plan</DialogTitle><DialogDescription>Friends count as confirmed guests once they RSVP.</DialogDescription></DialogHeader>
    <div className="my-5 rounded-lg border border-border bg-background p-4"><p className="text-caption text-muted-foreground">{isUndecided(plan) ? NO_DATE_LABEL : plan.date}{!(isUndecided(plan) && allDay) && <> · {allDay ? 'All day' : eventStart(plan, stops) || 'Time to be agreed'}</>}</p>{plan.end_time && !allDay && !isUndecided(plan) && <p className="mt-1 text-small text-muted-foreground">Ends {plan.end_date} at {plan.end_time.slice(0, 5)}</p>}<h3 className="mt-2 text-heading">{plan.title}</h3><p className="mt-2 text-small text-muted-foreground">{stops.map((s) => s.name).join(' → ')}</p></div>
    <div className="flex items-center gap-2 rounded-md border border-input p-3"><input aria-label="Event share link" readOnly value={url} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-small" /><button className="btn-secondary btn-sm" disabled={!url} onClick={copy}>{copied ? <Check size={16} /> : 'Copy'}</button></div>
    {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    <div className={`mt-5 grid gap-2 ${allowInvite ? 'grid-cols-4' : 'grid-cols-3'}`}>{allowInvite && <button className="ux-stat items-center px-2 text-small" onClick={() => setInvite(true)}><UserPlus size={20} />Invite</button>}
      <button className="ux-stat items-center px-2 text-small" disabled={!url || quick.stage === 'busy'} onClick={() => savedMessages ? setMessages(true) : layouts ? setCustom(true) : void quick.start({ title: plan.title, text: message, url })}><MoreHorizontal size={20} />Quick Share</button>
      <button className="ux-stat items-center px-2 text-small" disabled={!url} onClick={copy}><Copy size={20} />{copied ? 'Copied' : 'Copy Link'}</button>
      <button className="ux-stat items-center px-2 text-small" disabled={!url} onClick={() => setMore(true)}><MoreHorizontal size={20} />More</button></div>
    <ShareLinkStep share={quick} className="mt-4" />
    <p className="mt-4 text-small text-muted-foreground">{!url ? 'Public sharing is unavailable.' : plan.guests_can_invite === false ? 'Private event: people need the event password, or an invite in the app.' : 'Anyone with this link can view the event and RSVP without an account.'}</p>
  </div></DialogContent></Dialog>
    {allowInvite && <InviteFriendsModal open={invite && open} onClose={() => setInvite(false)} planId={plan.id} />}
    {savedMessages && messages && open && <MdSavedMessages plan={plan} url={url} passwordPlanId={passwordPlanId} onClose={() => setMessages(false)}
      onLayouts={layouts ? () => { setMessages(false); setCustom(true); } : undefined} />}
    {layouts && custom && open && <MdPlanShare plan={plan} stops={stops} url={url} settings={layouts} onClose={() => setCustom(false)}
      onShareUsual={() => void quick.start({ title: plan.title, text: message, url })} />}
    <ShareOnSocialDialog open={more && open} onClose={() => setMore(false)} title={plan.title} message={message} url={url} />
  </>;
}
