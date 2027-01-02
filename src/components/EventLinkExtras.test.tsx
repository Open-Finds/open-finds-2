import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { GuestEventBar, OpenInAppPrompt } from './EventLinkExtras';
import { appLink, pageFromAppLink, offersApp } from '../lib/openInApp';

vi.mock('../pages/Login', () => ({ LoginPage: ({ onBack }: { onBack: () => void }) => <div><p>Sign-in page</p><button onClick={onBack}>Back</button></div> }));

const ID = 'c0c7b3d8-a62c-4d09-ad43-f3c412ac31dc';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 [FB_IAB/MESSENGER]';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('an event link opened signed out has a bar with Sign in and the logo home (regression: stuck on the event page in Messenger, 20 Dec)', async () => {
  const user = userEvent.setup();
  render(<GuestEventBar><p>The event</p></GuestEventBar>);
  expect(screen.getByRole('link', { name: 'The Unsaved home page' })).toHaveAttribute('href', '#/');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(screen.getByText('Sign-in page')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('The event')).toBeInTheDocument();
});

it('offers the app only on Android browsers on the live site', () => {
  expect(offersApp(ANDROID, 'theunsaved.app')).toBe(true);
  expect(offersApp(ANDROID, 'www.theunsaved.app')).toBe(true);
  expect(offersApp('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'theunsaved.app')).toBe(false);
  expect(offersApp(ANDROID, 'theunsaved-git-feature-x.vercel.app')).toBe(false);
});

it('Open in app opens the live app on this event, falling back to the page; Not now hides it on this phone', async () => {
  const user = userEvent.setup();
  const { unmount } = render(<OpenInAppPrompt planId={ID} show />);
  const link = screen.getByRole('link', { name: 'Open in app' });
  expect(link.getAttribute('href')).toBe(appLink(`e/${ID}`, window.location.href));
  expect(link.getAttribute('href')).toMatch(new RegExp(`^intent://e/${ID}#Intent;scheme=theunsaved;package=com\\.example\\.openfinds2;S\\.browser_fallback_url=`));
  await user.click(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByRole('link', { name: 'Open in app' })).toBeNull();
  unmount();
  render(<OpenInAppPrompt planId={ID} show />);
  expect(screen.queryByRole('link', { name: 'Open in app' })).toBeNull();
});

it('does not ask again in this visit after a tap that came back (no app installed)', async () => {
  const { unmount } = render(<OpenInAppPrompt planId={ID} show />);
  screen.getByRole('link', { name: 'Open in app' }).addEventListener('click', (e) => e.preventDefault());
  await userEvent.click(screen.getByRole('link', { name: 'Open in app' }));
  unmount();
  render(<OpenInAppPrompt planId={ID} show />);
  expect(screen.queryByRole('link', { name: 'Open in app' })).toBeNull();
});

it('the app reads only event links it made', () => {
  expect(pageFromAppLink(`theunsaved://e/${ID}`)).toBe(`/plan/${ID}`);
  expect(pageFromAppLink('theunsaved://e/not-an-id')).toBeNull();
  expect(pageFromAppLink(`theunsaved://auth?code=1`)).toBeNull();
  expect(pageFromAppLink(undefined)).toBeNull();
});

it('a venue link offers the app too, on that venue and with its post (founder, 30 Dec: "where is the pop up?")', () => {
  render(<OpenInAppPrompt place={`/place/${ID}?post=www.instagram.com/reel/abc`} show />);
  expect(screen.getByText("See this place in the app, where you're signed in.")).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open in app' }).getAttribute('href')).toMatch(new RegExp(`^intent://place/${ID}\\?post=www\\.instagram\\.com/reel/abc#Intent;scheme=theunsaved;`));
});

it('the app opens the venue a link names, and nothing odd', () => {
  expect(pageFromAppLink(`theunsaved://place/${ID}?post=www.instagram.com/reel/abc`)).toBe(`/place/${ID}?post=www.instagram.com/reel/abc`);
  expect(pageFromAppLink(`theunsaved://place/${ID}?post=evil.example/x`)).toBe(`/place/${ID}`);
  expect(pageFromAppLink(`theunsaved://venue/${ID}?u=1`)).toBe(`/venue/${ID}?u=1`);
  expect(pageFromAppLink(`theunsaved://settings/${ID}`)).toBeNull();
});
