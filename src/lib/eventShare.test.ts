import { beforeEach, expect, it, vi } from 'vitest';
import jpeg from 'jpeg-js';

const loaded = vi.hoisted(() => ({ event: vi.fn() }));
vi.mock('../../api/_recommendation.js', async (original) => ({
  ...(await original<object>()),
  loadEvent: loaded.event,
}));
import eventPage from '../../api/event.js';
import { eventWhen } from '../../api/_page.js';
import { NO_DATE, NO_DATE_LABEL } from './noDate';
import { renderEventCard } from '../../api/event-image.js';
import { eventPhoto } from '../../api/_recommendation.js';

const id = '12d75c69-f934-40cb-8c43-1f3d10cfe876';
const origin = 'https://www.theunsaved.app';

function reply() {
  const res = { code: 0, headers: {} as Record<string, string>, body: '' as unknown,
    status(code: number) { res.code = code; return res; },
    setHeader(name: string, value: string) { res.headers[name.toLowerCase()] = value; },
    send(body: unknown) { res.body = body; return res; } };
  return res;
}

beforeEach(() => { loaded.event.mockReset(); vi.unstubAllEnvs(); });

it('gives chat apps the event photo, name and "you in?", and the date and time (founder, 8 Dec)', async () => {
  loaded.event.mockResolvedValue({ origin, event: { private: false, time: '18:00',
    plan: { title: 'Pho <night>', date: '2026-12-12', canceled: false, cover_url: `https://abc.supabase.co/storage/v1/object/public/event-photos/${id}/cover-1.jpg` } } });
  const res = reply();
  await eventPage({ query: { id } }, res);
  const html = String(res.body);
  expect(res.code).toBe(200);
  expect(html).toContain('<meta property="og:title" content="Pho &lt;night&gt; — you in?">');
  expect(html).toContain('<meta property="og:description" content="Sat 12 Dec · 6:00 PM">');
  expect(html).toContain(`content="${origin}/api/event-image?id=${id}&amp;v=cover-1.jpg"`);
  expect(html).toContain(`location.replace("/#/plan/${id}/rsvp")`);
});

it('shows nothing about a private event, because a link can be forwarded', async () => {
  loaded.event.mockResolvedValue({ origin, event: { private: true } });
  const res = reply();
  await eventPage({ query: { id } }, res);
  const html = String(res.body);
  expect(html).toContain('og:title" content="You\'re invited 💌"');
  expect(html).toContain('v=default');
});

it('a bad id opens the app home, never a built address', async () => {
  loaded.event.mockResolvedValue({ error: { status: 404, message: 'Event not found' } });
  const res = reply();
  await eventPage({ query: { id: '"><script>' } }, res);
  expect(res.code).toBe(404);
  expect(String(res.body)).toContain('location.replace("/")');
});

it('only fetches a cover photo from this project\'s own event-photos bucket', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co');
  expect(eventPhoto(`https://abc.supabase.co/storage/v1/object/public/event-photos/${id}/a.jpg`)).toBeTruthy();
  expect(eventPhoto(`https://evil.test/storage/v1/object/public/event-photos/${id}/a.jpg`)).toBeNull();
  expect(eventPhoto('https://abc.supabase.co/storage/v1/object/public/other/a.jpg')).toBeNull();
});

it('renders the default artwork as a small 1200 by 630 JPEG', async () => {
  const picture = Buffer.from(await renderEventCard());
  expect(jpeg.decode(picture)).toMatchObject({ width: 1200, height: 630 });
  expect(picture.length).toBeLessThan(300_000);
});

it('a link preview for an event with no date yet says so (the server keeps its own copy of the date)', () => {
  expect(eventWhen(NO_DATE, null)).toBe(NO_DATE_LABEL);
  expect(eventWhen('2026-12-12', '18:00')).toBe('Sat 12 Dec · 6:00 PM');
});
