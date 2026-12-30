import { expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const photo = vi.hoisted(() => ({ clear: vi.fn(async () => ({})) }));
vi.mock('../lib/eventPhoto', () => ({ clearEventPhoto: photo.clear, setEventPhoto: vi.fn() }));
vi.mock('../lib/supabase', () => ({ sortStops: (s: unknown[]) => s, updatePlan: vi.fn() }));
import { EventCover } from './EventCover';

it("changes or removes the plan's own photo from one \"…\", and asks before removing it", async () => {
  render(<EventCover plan={{ id: 'p1', title: 'Dinner', cover_url: 'https://x.example/a.jpg' } as never} canEdit onChange={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'More for the event photo' }));
  const menu = within(await screen.findByRole('dialog', { name: 'Event photo' }));
  expect(menu.getByRole('button', { name: 'Change photo' })).toBeInTheDocument();
  await userEvent.click(menu.getByRole('button', { name: 'Remove photo' }));
  const sure = within(await screen.findByRole('dialog', { name: 'Remove this photo?' }));
  expect(photo.clear).not.toHaveBeenCalled();
  await userEvent.click(sure.getByRole('button', { name: 'Remove photo' }));
  await waitFor(() => expect(photo.clear).toHaveBeenCalled());
});
