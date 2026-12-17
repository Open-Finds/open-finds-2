import { useState, type ReactNode } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { REASON_LABELS, type FeedbackValue, type Reason } from '../lib/aiSaveResults';

export type { FeedbackValue };

/**
 * "Wrong venue?" on one venue AI Save found, on the same line as the venue's own note (`children`), so it adds no line of
 * its own (founder, 17 Dec 2026: the two thumbs filled the screen and did not say what they were for). Tapping it is
 * recorded straight away, then offers one-tap reasons and an optional short note, each of which updates the same answer.
 * Undo takes it back, which is recorded as the venue being right.
 */
export function AiSaveFeedback({ venueName, value, onRate, children }: {
  venueName: string;
  value?: FeedbackValue;
  onRate: (value: FeedbackValue) => void;
  children?: ReactNode;
}) {
  const [note, setNote] = useState('');
  const wrong = value?.rating === 'dislike';
  const sent = !!note.trim() && note.trim() === value?.note;
  return <div className="grid gap-2">
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0 flex-1">{children}</div>
      {/* Small to look at, but 44px tall to tap. */}
      <button type="button" aria-label={wrong ? `Undo: ${venueName} is not wrong` : `Wrong venue? ${venueName}`}
        className="relative shrink-0 rounded-sm text-xs text-info underline after:absolute after:-inset-x-3 after:-inset-y-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onRate({ rating: wrong ? 'like' : 'dislike' })}>{wrong ? 'Undo' : 'Wrong venue?'}</button>
    </div>
    {value?.rating === 'dislike' && <div className="relative grid gap-2" role="group" aria-label={`What was wrong with ${venueName}?`}>
      <p className="text-small text-muted-foreground">What went wrong?</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(REASON_LABELS) as Reason[]).map(reason => (
          <Button key={reason} type="button" size="sm" variant={value.reason === reason ? 'secondary' : 'outline'} aria-pressed={value.reason === reason}
            onClick={() => onRate({ rating: 'dislike', reason, note: note.trim() || value.note })}>{REASON_LABELS[reason]}</Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input aria-label="Add a note (optional)" placeholder="Add a note (optional)" maxLength={200} value={note} onChange={event => setNote(event.target.value)} />
        <Button type="button" size="sm" variant="outline" disabled={!note.trim() || sent}
          onClick={() => onRate({ rating: 'dislike', reason: value.reason, note: note.trim() })}>{sent ? 'Sent' : 'Send'}</Button>
      </div>
    </div>}
  </div>;
}
