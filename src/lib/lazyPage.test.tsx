import { Suspense } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchPagesQuietly, lazyPage } from './lazyPage';

const reload = vi.fn();
beforeEach(() => { sessionStorage.clear(); reload.mockReset(); vi.stubGlobal('location', { ...window.location, reload }); });
afterEach(() => { vi.unstubAllGlobals(); });
const show = (Page: React.ComponentType) => render(<Suspense fallback="waiting"><Page /></Suspense>);

it('reloads once when a file from an older release is gone, and never in circles', async () => {
  const gone = (): Promise<React.ComponentType> => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
  show(lazyPage(gone, { quietly: false }));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(screen.getByText('waiting')).toBeInTheDocument();
  // The reload didn't help: say so, with a way on.
  show(lazyPage(gone, { quietly: false }));
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('with no signal it does not reload into nothing', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  show(lazyPage((): Promise<React.ComponentType> => Promise.reject(new Error('offline')), { quietly: false }));
  expect(await screen.findByText(/Check your connection/)).toBeInTheDocument();
  expect(reload).not.toHaveBeenCalled();
});

it('fetches the pages ahead of the first tap, even when one of them fails', async () => {
  const Page = () => <p>here</p>, bad = vi.fn(() => Promise.reject(new Error('x'))), good = vi.fn(async () => Page);
  lazyPage(bad); lazyPage(good);
  const stop = fetchPagesQuietly();
  await waitFor(() => expect(good).toHaveBeenCalled(), { timeout: 3000 });
  expect(bad).toHaveBeenCalled();
  stop();
});
