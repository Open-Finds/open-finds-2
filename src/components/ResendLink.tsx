import { Share2 } from 'lucide-react';
import type { Resend } from '../lib/resend';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const FEW = 3;
const listed = (names: string[]) => names.length > FEW ? `${names.slice(0, FEW - 1).join(', ')} and ${names.length - FEW + 1} others` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];

/** After the host picks or changes the date (founder, 30 Dec 2026): the link again, for people without the app, who save it to their own calendar from there. */
export function ResendLinkDialog({ why, names, onSend, onClose }: { why: Resend | null; names: string[]; onSend: () => void; onClose: () => void }) {
  return <Dialog open={!!why} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>{why === 'date' ? 'Date set. Send the link again?' : 'Send the link again?'}</DialogTitle>
      <DialogDescription className="[overflow-wrap:anywhere]">Friends in the app are told by us. {names.length ? `${listed(names)} answered without it, so they only hear from you.` : 'Anyone else you sent the link to only hears from you.'} They can add the {why === 'date' ? 'date' : 'new details'} to their own calendar from the link.</DialogDescription></DialogHeader>
    <button type="button" className="btn-primary w-full" onClick={onSend}><Share2 size={18} aria-hidden />Send the link</button>
    <button type="button" className="btn-ghost w-full" onClick={onClose}>Not now</button>
  </DialogContent></Dialog>;
}
