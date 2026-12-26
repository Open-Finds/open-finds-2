import type { ReactNode } from 'react';
import { PageTitle } from './PageTitle';
import { SegmentedControl } from './ui/segmented-control';

/** The top of Places, the same on both sides (founder, 26 Dec 2026): what I saved, and finding somewhere new (Quick Find). The bell sits to its right. */
export function PlacesHead({ tab, onTab, children }: { tab: 'saved' | 'find'; onTab: (tab: 'saved' | 'find') => void; children?: ReactNode }) {
  return <div className="flex min-h-11 items-center justify-between gap-2 pr-14">
    <PageTitle className="min-w-0">Places</PageTitle>
    <SegmentedControl ariaLabel="Saved places, or find new ones" tone="brand" className="shrink-0 auto-cols-fr [&>button]:px-3" value={tab} onChange={onTab}
      options={[{ value: 'saved', label: 'Saved' }, { value: 'find', label: 'Find' }]} />
    {children}
  </div>;
}
