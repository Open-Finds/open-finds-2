import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AiSaveFeedback, type FeedbackValue } from './AiSaveFeedback';

/** The component is controlled by its parent, so the tests keep the value the way the dialog does. */
function Harness({ onRate }: { onRate: (value: FeedbackValue) => void }) {
  const [value, setValue] = useState<FeedbackValue>();
  return <AiSaveFeedback venueName="Alpha" value={value} onRate={next => { setValue(next); onRate(next); }} />;
}
const wrong = () => screen.getByRole('button', { name: 'Wrong venue? Alpha' });

describe('"Wrong venue?" on a venue', () => {
  it('shows one small link beside the venue note, and no thumbs', () => {
    render(<AiSaveFeedback venueName="Alpha" onRate={vi.fn()}><span>Confirmed on Google Maps</span></AiSaveFeedback>);
    expect(screen.getAllByRole('button')).toEqual([wrong()]);
    expect(wrong()).toHaveTextContent('Wrong venue?');
    // On the same line as the note, so it adds no line to the card.
    expect(wrong().parentElement).toContainElement(screen.getByText('Confirmed on Google Maps'));
    expect(screen.queryByText('What went wrong?')).not.toBeInTheDocument();
  });

  it('records it straight away, then takes a reason with one tap', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(wrong());
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'dislike' });
    fireEvent.click(screen.getByRole('button', { name: 'Wrong venue' }));
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'dislike', reason: 'wrong_venue', note: undefined });
    expect(screen.getByRole('button', { name: 'Wrong venue' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Wrong address' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('adds an optional note to the same answer, keeps the reason, and says it was sent', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(wrong());
    fireEvent.click(screen.getByRole('button', { name: 'Missed a venue' }));
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Add a note (optional)'), { target: { value: '  Only found one of three  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'dislike', reason: 'missing_venue', note: 'Only found one of three' });
    expect(screen.getByRole('button', { name: 'Sent' })).toBeDisabled();
  });

  it('takes the answer back with Undo', () => {
    const onRate = vi.fn();
    render(<Harness onRate={onRate} />);
    fireEvent.click(wrong());
    fireEvent.click(screen.getByRole('button', { name: 'Undo: Alpha is not wrong' }));
    expect(onRate).toHaveBeenLastCalledWith({ rating: 'like' });
    expect(screen.queryByText('What went wrong?')).not.toBeInTheDocument();
    expect(wrong()).toBeInTheDocument();
  });
});
