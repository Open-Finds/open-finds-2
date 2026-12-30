import { expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const api = vi.hoisted(() => ({ remove: vi.fn(async () => {}) }));
vi.mock('../lib/supabase', () => ({ fetchFriends: async () => [], shareCollectionWithFriends: vi.fn(), removeCollectionMember: api.remove,
  fetchCollectionMembers: async () => [{ user_id: 'mia', display_name: 'Mia', username: 'mia', added_at: '' }] }));
import { ShareCollectionModal } from './ShareCollectionModal';

it('takes a friend out of a collection from their "…", only after asking', async () => {
  render(<ShareCollectionModal open onOpenChange={vi.fn()} collection={{ id: 'c1', name: 'Zoo', user_id: 'me', created_at: '' } as never} />);
  expect(await screen.findByRole('dialog', { name: 'Add friends to “Zoo”' })).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('tab', { name: /Who has it/ }));
  await userEvent.click(screen.getByRole('button', { name: 'More for Mia' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove from collection' }));
  const sure = within(await screen.findByRole('dialog', { name: 'Remove Mia?' }));
  expect(api.remove).not.toHaveBeenCalled();
  await userEvent.click(sure.getByRole('button', { name: 'Remove from collection' }));
  await waitFor(() => expect(api.remove).toHaveBeenCalledWith('c1', 'mia'));
});
