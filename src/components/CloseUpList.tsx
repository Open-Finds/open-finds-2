import type { ReactNode } from 'react';
import { useCloseUp } from '../lib/useCloseUp';

/** A list that closes up smoothly when one of its rows is taken out (lib/useCloseUp). */
export function CloseUpList({ label, ordered, children }: { label: string; ordered?: boolean; children: ReactNode }) {
  const ol = useCloseUp<HTMLOListElement>(), ul = useCloseUp<HTMLUListElement>();
  return ordered ? <ol ref={ol} aria-label={label}>{children}</ol> : <ul ref={ul} aria-label={label}>{children}</ul>;
}
