import { useState, type ReactNode } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { REASON_LABELS, type FeedbackValue, type Reason } from '../lib/aiSaveResults';
import { cn } from '../lib/utils';

export type { FeedbackValue };

const chosen = 'border-primary bg-primary-soft text-primary-text';

/**
 * A small like and dislike on one venue AI Save found. A dislike is recorded straight away, then offers one-tap reasons
 * and an optional short note, each of which updates the same answer. Tapping the other thumb changes it.
 * `children` sit at the start of the row (the venue's Edit button).
 */
export function AiSaveFeedback({ venueName, value, onRate, children }: {
  venueName: string;
  value?: FeedbackValue;
  onRate: (value: FeedbackValue) => void;
  children?: ReactNode;
}) {
  const [note, setNote] = useState('');
  const disliked = value?.rating === 'dislike';
  const sent = !!note.trim() && note.trim() === value?.note;
  return <div className="grid gap-2">
    <div className="flex items-center gap-2">
      {children}
      <div className="ml-auto flex gap-2" role="group" aria-label={`Is ${venueName} right?`}>
        <Button type="button" size="icon" variant="outline" aria-label={`Like: ${venueName} is right`} aria-pressed={value?.rating === 'like'}
          className={cn(value?.rating === 'like' && chosen)} onClick={() => { if (value?.rating !== 'like') onRate({ rating: 'like' }); }}>
          <ThumbsUp aria-hidden="true" />
        </Button>
        <Button type="button" size="icon" variant="outline" aria-label={`Dislike: ${venueName} is wrong`} aria-pressed={disliked}
          className={cn(disliked && chosen)} onClick={() => { if (!disliked) onRate({ rating: 'dislike' }); }}>
          <ThumbsDown aria-hidden="true" />
        </Button>
      </div>
    </div>
    {value?.rating === 'dislike' && <div className="grid gap-2" role="group" aria-label={`What was wrong with ${venueName}?`}>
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
