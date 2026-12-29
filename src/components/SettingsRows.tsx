import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

/** Related settings together, under a short name. */
export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="mt-6"><h2 className="mb-2 px-1 text-small font-semibold text-muted-foreground">{title}</h2>
    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">{children}</div></section>;
}

/** One setting: what it is, how it stands now, and its own page behind it, with the same name. */
export function SettingsRow({ icon: Icon, name, value, onClick }: { icon: LucideIcon; name: string; /** How it stands now, such as "Simple, light". */ value?: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
    <Icon size={20} className="shrink-0 text-muted-foreground" aria-hidden />
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3"><span className="text-label">{name}</span>{value && <span className="text-small text-muted-foreground">{value}</span>}</span>
    <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden /></button>;
}
