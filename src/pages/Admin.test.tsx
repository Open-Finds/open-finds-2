import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { AdminPage } from './Admin';
import { NotificationsPage } from './Notifications';

const api = vi.hoisted(() => ({ navigate: vi.fn(), fetchReviewsToCheck: vi.fn(), role: 'admin' }));
vi.mock('../lib/router', () => ({ navigate: api.navigate }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ role: api.role, profileLoaded: true, session: null, refreshProfile: vi.fn() }) }));
vi.mock('../lib/placeSocial', () => ({ fetchReviewsToCheck: api.fetchReviewsToCheck, fetchPlacesToCheck: async () => [{ place_id: 'w1' }] }));
vi.mock('../components/PostReportsPanel', () => ({ PostReportsPanel: () => <p>The panel</p> }));
vi.mock('../lib/aiSaveInbox', () => ({ useAiSaveInbox: () => [], describeItem: vi.fn(), removeFromInbox: vi.fn() }));
vi.mock('../lib/supabase', async (original) => ({
  ...await original<typeof import('../lib/supabase')>(),
  fetchAdminPartners: async () => [], fetchTeam: async () => [], fetchPayouts: async () => [], fetchVisitRate: async () => 0, fetchAiUsageSummary: () => new Promise(() => {}),
  // Two people reported the same post: one thing to check.
  fetchPostReports: async () => [{ post_id: 'p1' }, { post_id: 'p1' }], fetchCommentReports: async () => [],
  fetchNotifications: async () => [{ id: 'n1', type: 'review_photos', title: 'Review photos to check', body: 'Open Admin, then Reports.', data: { type: 'review_photos' }, read: true, created_at: new Date().toISOString() }],
}));
beforeEach(() => { api.navigate.mockClear(); api.role = 'admin'; api.fetchReviewsToCheck.mockReset().mockResolvedValue([{ id: 'r1' }]); });

it('says on the overview and on the tab that something waits, one tap away', async () => {
  render(<AdminPage onBack={() => {}} />);
  const row = await screen.findByRole('button', { name: /3 to check/ });
  // Second, so a phone shows it without sliding the row.
  expect(screen.getByRole('navigation', { name: 'Admin sections' }).querySelectorAll('button')[1]).toHaveTextContent('Reports and photos3');
  await userEvent.click(row);
  expect(api.navigate).toHaveBeenCalledWith('/admin/reports');
});

it('does not ask for a manager, who cannot check them', async () => {
  api.role = 'manager';
  render(<AdminPage onBack={() => {}} />);
  await screen.findByText('Venues submitted');
  expect(api.fetchReviewsToCheck).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: /to check/ })).toBeNull();
});

it('the note in the bell opens the photos, not the overview', async () => {
  render(<NotificationsPage onBack={() => {}} onOpenFriends={() => {}} onOpenAiSave={() => {}} />);
  await userEvent.click(await screen.findByText('Review photos to check'));
  expect(api.navigate).toHaveBeenCalledWith('/admin/reports');
});
