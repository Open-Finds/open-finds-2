import { useEffect, useRef } from 'react';

/** Runs `startOver` each time `signal` rises, but not when the page first opens. */
export function useStartOver(signal: number, startOver: () => void) {
  const last = useRef(signal);
  const run = useRef(startOver);
  run.current = startOver;
  useEffect(() => {
    if (last.current === signal) return;
    last.current = signal;
    run.current();
  }, [signal]);
}
