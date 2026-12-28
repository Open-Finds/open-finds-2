import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { GUIDE, type GuidePage } from '../lib/guide';
import { FullPage } from './FullPage';
import { SettingsRow } from './SettingsRows';
import { CalendarDays, CalendarPlus, Compass, Home, Images, MapPin, Ticket, Zap, type LucideIcon } from 'lucide-react';

const ICONS: Record<GuidePage, LucideIcon> = { home: Home, discover: Compass, saved: MapPin, quickfind: Zap, planner: CalendarPlus, events: CalendarDays, friends: Images, settings: Home };

/** How the app works (founder, 17 Dec): the whole app, one sentence for each thing, each page on its own. */
export function AppGuide({ onBack, onOpenPage }: { onBack: () => void; onOpenPage: (page: GuidePage) => void }) {
  const [open, setOpen] = useState<number | null>(null), part = open === null ? null : GUIDE[open];
  return <FullPage title="How the app works" onBack={onBack}>
    <div className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
      {GUIDE.map(({ title, page }, i) => <SettingsRow key={title} icon={page ? ICONS[page] : Ticket} name={title} onClick={() => setOpen(i)} />)}</div>
    {part && <FullPage title={part.title} onBack={() => setOpen(null)}
      footer={part.page && <button type="button" className="btn-primary w-full" onClick={() => onOpenPage(part.page!)}>Open {part.title}<ArrowRight size={18} aria-hidden /></button>}>
      <dl className="mt-4 space-y-4">{part.lines.map(([name, what], i) => <div key={name + i}><dt className="text-label">{name}</dt><dd className="mt-0.5 text-body text-muted-foreground">{what}</dd></div>)}</dl>
    </FullPage>}
  </FullPage>;
}
