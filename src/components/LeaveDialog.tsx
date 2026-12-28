import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** Leaving with something not saved: the same words everywhere (founder, 28 Dec 2026). `text`: what happens to it, when it isn't simply lost. */
export function LeaveDialog({ open, text = 'What you changed is not saved yet.', onStay, onLeave }: { open: boolean; text?: string; onStay: () => void; onLeave: () => void }) {
  return <Dialog open={open} onOpenChange={(o) => { if (!o) onStay(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Leave without saving?</DialogTitle><DialogDescription>{text}</DialogDescription></DialogHeader>
    <button type="button" className="btn-primary w-full" onClick={onStay}>Keep editing</button>
    <button type="button" className="btn-ghost w-full text-destructive-text" onClick={onLeave}>Leave</button>
  </DialogContent></Dialog>;
}
