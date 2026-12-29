import { useMemo, useState, type RefObject } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { MD_FEATURES } from '../lib/mdSettings';

type Entry = { label: string; words: string; /** The heading or button on the page that says this. */ find?: RegExp; /** Or the control's ID in MD's Settings. */ md?: string };

const ENTRIES: Entry[] = [
  { label: 'Appearance and themes', words: 'dark light system mode look colour color theme font comic', find: /^appearance/i },
  { label: 'Edit Home', words: 'tiles widgets move resize', find: /^edit home/i },
  { label: 'Notifications', words: 'alerts push bell browser reminders', find: /^notifications/i },
  { label: 'What friends see', words: 'private privacy sharing saves visits', find: /^what friends see/i },
  { label: 'Shared links', words: 'private privacy sharing', find: /^shared links/i },
  { label: 'Location', words: 'gps map near me permissions', find: /^location/i },
  { label: 'Display name, username and photo', words: 'profile account change name handle at friends picture', find: /^edit profile/i },
  { label: 'Email and password', words: 'account security login change delete my account', find: /^login and security/i },
  { label: 'Help and feedback', words: 'support contact', find: /^help and feedback/i },
  { label: 'Terms of use', words: 'legal rules', find: /^terms of use/i },
  { label: 'Privacy policy', words: 'legal data', find: /^privacy policy/i },
  { label: 'Subscription and credits', words: 'premium plan billing pay reviews ai earn', find: /^subscription and credits/i },
  { label: 'Venue partner', words: 'business promote', find: /^(become a venue partner|venue dashboard)/i },
  { label: 'Event checklist', words: 'to do list bring', find: /^event checklist/i },
  { label: 'Share posts into the app', words: 'instagram tiktok facebook share', find: /^share posts/i },
  { label: 'Admin', words: 'team sponsored venues commission', find: /^admin/i },
  { label: 'How the app works', words: 'how to use tutorial tour walkthrough tips help', find: /^how the app works/i },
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
