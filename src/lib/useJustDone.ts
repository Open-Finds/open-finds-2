import { useCallback, useEffect, useRef, useState } from 'react';

/** "Saved" for a moment after something worked, then back to the button's own words. */
export function useJustDone(ms = 2500) {
  const [done, setDone] = useState(false), timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const say = useCallback(() => { setDone(true); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setDone(false), ms); }, [ms]);
  const clear = useCallback(() => { window.clearTimeout(timer.current); setDone(false); }, []);
  return [done, say, clear] as const;
}
