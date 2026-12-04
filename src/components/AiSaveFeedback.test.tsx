import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AiSaveFeedback, type FeedbackValue } from './AiSaveFeedback';

/** The component is controlled by its parent, so the tests keep the value the way the dialog does. */
function Harness({ onRate }: { onRate: (value: FeedbackValue) => void }) {
  const [value, setValue] = useState<FeedbackValue>();
  return <AiSaveFeedback venueName="Alpha" value={value} onRate={next => { setValue(next); onRate(next); }} />;
}
const like = () => screen.getByRole('button', { name: 'Like: Alpha is right' });
const dislike = () => screen.getByRole('button', { name: 'Dislike: Alpha is wrong' });

describe('the like and dislike on a venue', () => {
  it('shows the two thumbs, neither chosen', () => {
    render(<Harness onRate={vi.fn()} />);
    expect(like()).toHaveAttribute('aria-pressed', 'false');
    expect(dislike()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('What went wrong?')).not.toBeInTheDocument();
  });

  it('records a like once', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(like());
    fireEvent.click(like());
    expect(onRate.mock.calls).toEqual([[{ rating: 'like' }]]);
    expect(like()).toHaveAttribute('aria-pressed', 'true');
  });

  it('records a dislike straight away, then takes a reason with one tap', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(dislike());
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'dislike' });
    fireEvent.click(screen.getByRole('button', { name: 'Wrong venue' }));
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'dislike', reason: 'wrong_venue', note: undefined });
    expect(screen.getByRole('button', { name: 'Wrong venue' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Wrong address' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('adds an optional note to the same answer, keeps the reason, and says it was sent', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(dislike());
    fireEvent.click(screen.getByRole('button', { name: 'Missed a venue' }));
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Add a note (optional)'), { target: { value: '  Only found one of three  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'dislike', reason: 'missing_venue', note: 'Only found one of three' });
    expect(screen.getByRole('button', { name: 'Sent' })).toBeDisabled();
  });

  it('changes the answer by tapping the other thumb', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(dislike());
    fireEvent.click(like());
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'like' });
    expect(screen.queryByText('What went wrong?')).not.toBeInTheDocument();
  });
});
