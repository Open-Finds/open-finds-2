import { useCallback, useEffect, useRef, useState } from 'react';

export type ToastMessage = { text: string; undo?: () => void };
/** One short message at a time, gone after a few seconds. */
export function useToast() {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = useCallback((next: ToastMessage | null) => {
    window.clearTimeout(timer.current);
    setMessage(next);
    if (next) timer.current = window.setTimeout(() => setMessage(null), 6000);
  }, []);
  return [message, show] as const;
}
