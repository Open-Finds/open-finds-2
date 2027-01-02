import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '../lib/utils';
import { PageTitle } from './PageTitle';

/**
 * The top of a page inside the app's own frame: Back, the title and what is done here. It stays at the top while the page
 * scrolls (founder, 26 Dec 2026), like FullPage's. `bell`: leaves the corner to the app's bell.
 */
export function PageHead({ title, onBack, bell = true, backLabel = 'Back', children }: { title: ReactNode; onBack: () => void; bell?: boolean; backLabel?: string; children?: ReactNode }) {
  return <header className={cn('page-head', bell && 'page-head-bell')}>
    <button type="button" className="page-round" aria-label={backLabel} onClick={onBack}><ChevronLeft size={24} aria-hidden /></button>
    <PageTitle className="min-w-0 flex-1">{title}</PageTitle>
    {children}
  </header>;
}
