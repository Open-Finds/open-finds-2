import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { TipPage } from '../lib/tips';
import { GUIDE, TIPS } from '../lib/tips';
import { handleBack } from '../lib/back';
import { saveSeenTips } from '../lib/supabase';
import { AppGuide } from './AppGuide';
import { QuokkaTips } from './QuokkaTips';
import { ThemeProvider } from './ThemeProvider';

vi.mock('../lib/supabase', () => ({ saveSeenTips: vi.fn(() => Promise.resolve()) }));

const USER = { id: 'u1', user_metadata: {} as Record<string, unknown> };
const App = ({ page = 'venues', buttons = ['save-venues', 'select', 'collections'], waiting = [], user = USER, children, ...rest }: {
  page?: TipPage | null; buttons?: string[]; waiting?: string[]; user?: typeof USER; children?: React.ReactNode;
  paused?: boolean; replayPage?: TipPage | null; onReplayed?: () => void;
}) => <ThemeProvider>
  {buttons.map((id) => <button key={id} data-tip={id} data-tip-wait={waiting.includes(id) || undefined}>{id}</button>)}
  {children}
  <QuokkaTips user={user} page={page} {...rest} />
</ThemeProvider>;
const wait = (ms = 1500) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const tip = () => document.getElementById('quokka-tip')?.textContent ?? null;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 50, left: 20, right: 120, bottom: 90, width: 100, height: 40, x: 20, y: 50, toJSON: () => ({}) });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.mocked(saveSeenTips).mockClear(); });

describe('QuokkaTips', () => {
  it('goes through the page once, then never again', async () => {
    const { unmount } = render(<App />);
    await wait();
    expect(tip()).toBe(TIPS.venues[0].text);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    tap('Next'); expect(tip()).toBe(TIPS.venues[1].text);
    tap('Next'); expect(tip()).toBe(TIPS.venues[3].text);
    tap('Got it'); expect(tip()).toBeNull();
    expect(saveSeenTips).toHaveBeenCalledTimes(1);
    expect(saveSeenTips).toHaveBeenCalledWith(['save-venues', 'select', 'collections']);
    unmount(); render(<App />); await wait();
    expect(tip()).toBeNull();
  });

  it('explains a button that only appears later, at that moment', async () => {
    const { rerender } = render(<App />);
    await wait(); tap('Next'); tap('Next'); tap('Got it');
    rerender(<App buttons={['save-venues', 'collections', 'add-to-plan']} />);
    await wait();
    expect(tip()).toBe(TIPS.venues[2].text);
  });

  it('knows what was seen on another phone', async () => {
    render(<App user={{ id: 'u1', user_metadata: { tips_seen: ['save-venues', 'select', 'collections'] } }} />);
    await wait();
    expect(tip()).toBeNull();
  });

  it('Skip ends this page only; Turn off all tips ends every page', async () => {
    const { rerender } = render(<App />);
    await wait(); tap('Skip');
    rerender(<App page="events" buttons={['month']} />); await wait();
    expect(tip()).toBe(TIPS.events[0].text);
    tap('Turn off all tips');
    rerender(<App page="home" buttons={['swipe-menu']} />); await wait();
    expect(tip()).toBeNull();
  });

  it('waits for a window to close, and steps aside, unseen, when one opens', async () => {
    const { rerender } = render(<App><div role="dialog">Friends can now see your saves</div></App>);
    await wait(); expect(tip()).toBeNull();
    rerender(<App />); await wait(); expect(tip()).toBe(TIPS.venues[0].text);
    rerender(<App><div role="dialog">Another</div></App>); await wait(); expect(tip()).toBeNull();
    rerender(<App />); await wait(); expect(tip()).toBe(TIPS.venues[0].text);
  });

  it('holds tips back from someone part way through a plan, but not from Show me', async () => {
    const onReplayed = vi.fn();
    const plan = { page: 'planner' as const, buttons: ['random', 'saved', 'own'], waiting: ['random', 'saved', 'own'] };
    const { rerender } = render(<App {...plan} />);
    await wait(); expect(tip()).toBeNull();
    rerender(<App {...plan} replayPage="planner" onReplayed={onReplayed} />); await wait();
    expect(tip()).toBe(TIPS.planner[0].text);
    tap('Skip'); expect(onReplayed).toHaveBeenCalled();
  });

  it("Show me works for tips already seen, and ends when they go to another page", async () => {
    const onReplayed = vi.fn();
    const seen = { id: 'u1', user_metadata: { tips_seen: ['off', 'month'] } };
    const { rerender } = render(<App user={seen} page="events" buttons={['month']} replayPage="events" onReplayed={onReplayed} />);
    await wait(); expect(tip()).toBe(TIPS.events[0].text);
    expect(onReplayed).not.toHaveBeenCalled();
    rerender(<App user={seen} page="home" buttons={['swipe-menu']} replayPage="events" onReplayed={onReplayed} />);
    expect(onReplayed).toHaveBeenCalled();
  });

  it('on a phone the menu tip waits for a swipe or tap, then never returns (founder, 17 Dec)', async () => {
    vi.stubGlobal('innerWidth', 390);
    const home = { page: 'home' as const, buttons: ['swipe-menu'] };
    const { rerender, unmount } = render(<App {...home} />);
    await wait(10_000);
    expect(tip()).toBe(TIPS.home[0].text);
    expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument();
    expect(saveSeenTips).not.toHaveBeenCalled();
    rerender(<App page="events" buttons={[]} />);
    expect(saveSeenTips).toHaveBeenCalledWith(['swipe-menu']);
    unmount(); render(<App {...home} />); await wait();
    expect(tip()).toBeNull();
  });

  it("the phone's Back button closes the tip and nothing else", async () => {
    const under = vi.fn();
    document.addEventListener('keydown', under);
    render(<App />); await wait();
    act(() => { expect(handleBack(true)).toBe(true); });
    expect(tip()).toBeNull();
    expect(under).not.toHaveBeenCalled();
    document.removeEventListener('keydown', under);
  });
});

it('keeps every tip and guide line to one short sentence', () => {
  for (const { text } of Object.values(TIPS).flat()) expect(text.split(/\s+/).length).toBeLessThanOrEqual(16);
  for (const [name, what] of GUIDE.flatMap((g) => g.lines)) expect(what.match(/[.!?](\s|$)/g), name).toHaveLength(1);
  const ids = Object.values(TIPS).flat().map((t) => t.id);
  expect(new Set(ids).size).toBe(ids.length);
});

it('Settings guide: Show me closes the window and goes to the page', () => {
  const onShow = vi.fn();
  render(<ThemeProvider><AppGuide onShow={onShow} /></ThemeProvider>);
  fireEvent.click(screen.getByRole('button', { name: /How the app works/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Show me Calendar', hidden: true }));
  expect(onShow).toHaveBeenCalledWith('events');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
