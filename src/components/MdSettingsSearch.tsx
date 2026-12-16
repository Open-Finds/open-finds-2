import { useMemo, useState, type RefObject } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { MD_FEATURES } from '../lib/mdSettings';

type Entry = { label: string; words: string; /** The heading or button on the page that says this. */ find?: RegExp; /** Or the control's ID in MD's Settings. */ md?: string };

const ENTRIES: Entry[] = [
  { label: 'Appearance and themes', words: 'dark light system mode look colour color theme font comic', find: /^(appearance|theme|look)/i },
  { label: 'Privacy & shared links', words: 'private sharing friends link', find: /^privacy & shared links/i },
  { label: 'Browser notifications', words: 'alerts push bell', find: /^enable browser notifications/i },
  { label: 'Location permissions', words: 'gps map near me', find: /^location permissions/i },
  { label: 'Display name', words: 'profile account change name', find: /^display name/i },
  { label: 'Username', words: 'profile account handle at friends', find: /^username/i },
  { label: 'Dietary preferences', words: 'food vegan vegetarian halal kosher gluten allergy', find: /^dietary preferences/i },
  { label: 'Email address', words: 'account login', find: /^email address/i },
  { label: 'Change password', words: 'account security login', find: /^change password/i },
  { label: 'Help & feedback', words: 'support terms', find: /^help & feedback/i },
  { label: 'Credits', words: 'reviews ai earn', find: /^credits/i },
  { label: 'Subscription', words: 'premium plan billing pay', find: /^subscription/i },
  { label: 'Venue partner', words: 'business promote', find: /^venue partner/i },
  { label: 'Admin', words: 'team sponsored venues commission', find: /^admin/i },
  { label: 'Replay walkthrough', words: 'how to use tutorial tour help', find: /^how to use/i },
  { label: 'Sign out', words: 'log out logout leave', find: /^sign out/i },
  { label: "MD's Settings: turn everything on or off", words: 'master switch developer options advanced', md: 'md-master' },
  ...MD_FEATURES.map(feature => ({ label: feature.label, words: `md michael developer advanced ${feature.category} ${feature.description}`, md: `md-${feature.key}` })),
];

const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();
function locate(page: HTMLElement | null, find: RegExp): HTMLElement | undefined {
  return [...(page?.querySelectorAll<HTMLElement>('h2, h3, summary, button') ?? [])].find(element => find.test(textOf(element)));
}

/** Every word typed has to be in the name or its keywords; names that match come first. */
function results(entries: Entry[], query: string): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  const inName = (entry: Entry) => words.every(word => entry.label.toLowerCase().includes(word));
  return entries.filter(entry => words.every(word => `${entry.label} ${entry.words}`.toLowerCase().includes(word))).sort((a, b) => Number(inName(b)) - Number(inName(a)));
}

/** MD's Settings, tracker 23: find a setting by name and go straight to it. Only settings this account has are listed. */
export function MdSettingsSearch({ page, onMd }: { page: RefObject<HTMLElement>; onMd: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const here = useMemo(() => open ? ENTRIES.filter(entry => entry.md || locate(page.current, entry.find!)) : [], [open, page]);
  const found = results(here, query);
  const go = (entry: Entry) => {
    setOpen(false); setQuery('');
    // After the window has closed and given focus back.
    window.setTimeout(() => {
      if (entry.md) { onMd(entry.md); return; }
      const target = locate(page.current, entry.find!);
      if (!target) return;
      for (let box = target.closest('details'); box; box = box.parentElement?.closest('details') ?? null) box.open = true;
      target.scrollIntoView?.({ block: 'center' });
      if (!target.matches('button, summary')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }, 50);
  };
  return <>
    <Button type="button" variant="outline" className="mb-6 w-full justify-start" onClick={() => setOpen(true)}><Search aria-hidden="true" />Search settings</Button>
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) setQuery(''); }}><DialogContent className="max-h-[80dvh] grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden">
      <DialogHeader><DialogTitle>Search settings</DialogTitle><DialogDescription className="sr-only">Type a word, then choose a setting to go to it.</DialogDescription></DialogHeader>
      <Input type="search" aria-label="Search settings" placeholder="Password, dark, checklist…" value={query} onChange={event => setQuery(event.target.value)} />
      {found.length ? <ul className="min-h-0 overflow-y-auto" aria-label="Settings found">{found.map(entry => <li key={entry.md ?? entry.label}>
        <button type="button" onClick={() => go(entry)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-muted">
          <span className="min-w-0"><span className="block text-label">{entry.label}</span>{entry.md && <span className="block text-small text-muted-foreground">MD's Settings</span>}</span><ChevronRight size={18} className="shrink-0" aria-hidden="true" />
        </button></li>)}</ul>
        : <p role="status" className="text-small text-muted-foreground">No settings match “{query.trim()}”.</p>}
    </DialogContent></Dialog>
  </>;
}
