import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { copyToClipboard, shareOrCopy, shareTextOnly } from './invite';

/**
 * Resolves true once the person leaves the app (to the chat app they picked)
 * and comes back, false if they never leave within `leaveMs` or don't come
 * back within `backMs`. Android's share menu sits on top of the app without
 * hiding it, so cancelling the menu never counts as a return.
 */
export function waitForReturn(signal: AbortSignal, leaveMs = 60_000, backMs = 10 * 60_000): Promise<boolean> {
  return new Promise((resolve) => {
    let left = false;
    let timer = window.setTimeout(() => finish(false), leaveMs);
    const finish = (value: boolean) => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onChange);
      signal.removeEventListener('abort', onAbort);
      resolve(value);
    };
    const onAbort = () => finish(false);
    const onChange = () => {
      if (document.visibilityState === 'hidden' && !left) {
        left = true;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => finish(false), backMs);
      } else if (document.visibilityState === 'visible' && left) {
        // A moment for the app to settle before the second menu opens.
        window.clearTimeout(timer);
        timer = window.setTimeout(() => finish(true), 400);
      }
    };
    if (signal.aborted) { finish(false); return; }
    document.addEventListener('visibilitychange', onChange);
    signal.addEventListener('abort', onAbort);
  });
}

export type ShareStage = 'idle' | 'busy' | 'link' | 'done';

/**
 * One Share button, two messages (founder, 8 Dec): the warm text goes first as
 * its own bubble, then the link alone, so the chat app turns it into a preview
 * card. Android can't drop two messages with one tap, so the share menu opens
 * twice: the second time by itself once the person comes back from the chat
 * app. Browsers need a tap for each share menu, so there (and as a fallback)
 * stage 'link' shows a "Send the link" button.
 */
type Senders = {
  text?: (title: string, text: string) => Promise<'shared' | 'copied' | 'cancelled'>;
  link?: (title: string, url: string) => Promise<'shared' | 'copied' | 'cancelled'>;
  /**
   * Send the words and the link as one message, in one share menu. The
   * second menu often never came back on a phone, so the link was lost
   * (founder phone test, 8 Dec). Chat apps still show a preview card for a
   * link inside a message.
   */
  together?: boolean;
};

export function useTwoStepShare(senders: Senders = {}) {
  const send = useRef(senders);
  send.current = senders;
  const [stage, setStage] = useState<ShareStage>('idle');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ title: string; url: string; afterText: boolean } | null>(null);
  const waiting = useRef<AbortController | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; waiting.current?.abort(); }, []);

  const sendLink = useCallback(async () => {
    const next = pending.current;
    if (!next) return;
    waiting.current?.abort();
    setStage('busy'); setError('');
    try {
      const result = await (send.current.link ?? ((title: string, url: string) => shareOrCopy(title, '', url)))(next.title, next.url);
      if (!alive.current) return;
      if (result === 'cancelled') { if (next.afterText) setStage('link'); else { pending.current = null; setStage('idle'); } return; }
      if (result === 'copied') setCopied(true);
      pending.current = null;
      setStage('done');
    } catch {
      if (alive.current) { if (next.afterText) setStage('link'); else { pending.current = null; setStage('idle'); } setError('Could not send the link. Try again.'); }
    }
  }, []);

  /** `url` may be a promise (Quick Share publishes the venue first). */
  const start = useCallback(async ({ title, text, url }: { title: string; text: string; url: string | (() => Promise<string>) }) => {
    waiting.current?.abort();
    setStage('busy'); setError(''); setCopied(false);
    try {
      const link = typeof url === 'string' ? url : await url();
      if (!link) throw new Error('No link');
      if (send.current.together) {
        const result = await shareOrCopy(title, text, link);
        if (!alive.current) return;
        if (result === 'cancelled') { setStage('idle'); return; }
        setCopied(result === 'copied'); setStage('done');
        return;
      }
      pending.current = { title, url: link, afterText: false };
      if (!text.trim()) { await sendLink(); return; }
      const result = await (send.current.text ?? shareTextOnly)(title, text);
      if (!alive.current) return;
      if (result === 'cancelled') { pending.current = null; setStage('idle'); return; }
      if (result === 'copied') {
        // No share menu at all: copy the whole invite, link included, to paste.
        if (!await copyToClipboard(text.trim() + '\n' + link)) throw new Error('Copy failed');
        pending.current = null;
        setCopied(true); setStage('done');
        return;
      }
      if (pending.current) pending.current.afterText = true;
      setStage('link');
      if (Capacitor.getPlatform() !== 'android') return;
      const controller = new AbortController();
      waiting.current = controller;
      if (await waitForReturn(controller.signal) && alive.current && pending.current) await sendLink();
    } catch {
      if (alive.current) { pending.current = null; setStage('idle'); setError('Could not share. Try again.'); }
    }
  }, [sendLink]);

  const reset = useCallback(() => { waiting.current?.abort(); pending.current = null; setStage('idle'); setCopied(false); setError(''); }, []);

  return { stage, copied, error, start, sendLink, reset };
}

export type TwoStepShare = ReturnType<typeof useTwoStepShare>;
