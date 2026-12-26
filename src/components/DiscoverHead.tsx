import type { ReactNode } from 'react';
import { PageTitle } from './PageTitle';
import { SegmentedControl } from './ui/segmented-control';

export type DiscoverTab = 'you' | 'find' | 'saved';

/** The top of Discover, the same on every side (founder, 26 Dec 2026): what friends save and plan, Quick Find, and what I saved. The bell sits to its right. */
export function DiscoverHead({ tab, onTab, children }: { tab: DiscoverTab; onTab: (tab: DiscoverTab) => void; /** Beside the bell. */ children?: ReactNode }) {
  return <>
    <div className="flex min-h-11 items-center justify-between gap-2 pr-14"><PageTitle className="min-w-0">Discover</PageTitle>{children}</div>
    <SegmentedControl ariaLabel="What to show" tone="brand" className="mt-2 w-full auto-cols-fr [&>button]:min-h-11 [&>button]:px-1 [&>button]:text-[0.9375rem]" value={tab} onChange={onTab}
      options={[{ value: 'you', label: 'For you' }, { value: 'find', label: 'Quick Find' }, { value: 'saved', label: 'Saved' }]} />
  </>;
}
