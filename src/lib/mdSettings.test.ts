import { describe, expect, it, beforeEach } from 'vitest';
import {
  DEFAULT_LAYOUT, DEFAULT_NAV, menuPages, allLayouts, quickActions, cleanSettings, dropPendingShare, exportSettings, importSettings, isOn, keepPendingShare,
  readCached, readPendingShares, renderLayout, takePendingShares,
} from './mdSettings';

describe('MD settings', () => {
  beforeEach(() => localStorage.clear());

  it('is off by default, for new accounts and signed out', () => {
    expect(isOn(readCached('someone'), 'backgroundSave')).toBe(false);
    expect(isOn(readCached(), 'keepSignedOutShares')).toBe(false);
  });

  it('keeps only known toggles and well-formed layouts', () => {
    const clean = cleanSettings({
      features: { backgroundSave: true, quickShareFormat: 'yes', unknown: true },
      layouts: [{ id: 'default', name: 'x', template: 'y' }, { id: 'a', name: '  Mine ', template: '{name}' }, { id: 2 }],
    });
    expect(clean.features).toEqual({ backgroundSave: true });
    expect(clean.layouts).toEqual([{ id: 'a', name: 'Mine', template: '{name}' }]);
    expect(allLayouts(clean)[0]).toBe(DEFAULT_LAYOUT);
  });

  it('exports and restores the same settings', () => {
    const settings = { features: { advancedQuickShare: true }, layouts: [{ id: 'a', name: 'Short', template: '{name} {link}' }], quickButton: ['pasteText' as const],
      nav: [...DEFAULT_NAV].reverse(), paused: true, checklistView: 'page' as const, seenUpdates: ['19-stop-dates'], planPrivacy: 'ask' as const, popupSeen: ['24-plan-after-save'],
      messages: ['Keen?'], calendar: { planTitle: '{name}!', planNotes: '{info}', stopTitle: '{stop}', stopNotes: '' }, units: 'imperial' as const, navMotion: 'static' as const,
      home: [{ id: 'upcoming' as const, show: true }, { id: 'next' as const, show: false }, { id: 'stats' as const, show: true }, { id: 'progress' as const, show: true }, { id: 'ready' as const, show: true }],
      checklistTemplates: [{ id: 't1', name: 'Camping', items: [{ id: 'h', text: 'Essential', done: false, kind: 'heading' as const }, { id: 'a', text: 'Tent', done: false, contribute: true }] }], checklistNewShared: false };
    expect(importSettings(exportSettings(settings))).toEqual(settings);
    expect(() => importSettings('{"kind":"other"}')).toThrow();
    expect(() => importSettings('not json')).toThrow();
  });

  it('renders the default layout like the tracker example', () => {
    expect(renderLayout(DEFAULT_LAYOUT.template, {
      message: 'anyone want to go?', name: 'Sydney Camera Market', address: '200 Stanmore Rd, Stanmore, NSW 2048, Australia',
      link: 'https://www.instagram.com/p/DfjSofGJMXi/',
    })).toBe('anyone want to go?\n\n• Sydney Camera Market\n• 200 Stanmore Rd, Stanmore, NSW 2048, Australia\n\nhttps://www.instagram.com/p/DfjSofGJMXi/\n\nQuick Shared using The Unsaved');
  });

  it('drops an empty message without leaving a gap, and fills venue chips in the message', () => {
    expect(renderLayout(DEFAULT_LAYOUT.template, { name: 'Cafe', address: '1 St', link: 'https://x.test/p' }))
      .toBe('• Cafe\n• 1 St\n\nhttps://x.test/p\n\nQuick Shared using The Unsaved');
    expect(renderLayout('{message}', { message: 'Try [venue name]!', name: 'Cafe' })).toBe('Try Cafe!');
  });

  it('keeps shares made while signed out until they are taken', () => {
    keepPendingShare({ link: 'https://a.test', at: 1 });
    keepPendingShare({ link: 'https://b.test', at: 2 });
    keepPendingShare({ link: 'https://a.test', at: 3 });
    expect(readPendingShares().map(item => item.link)).toEqual(['https://a.test', 'https://b.test']);
    dropPendingShare('https://b.test');
    expect(takePendingShares()).toHaveLength(1);
    expect(readPendingShares()).toEqual([]);
  });

  it('opens Quick Find from the middle button unless the toggle is on and something is ticked', () => {
    expect(quickActions(cleanSettings({ quickButton: ['pasteText'] }))).toEqual(['quickFind']);
    expect(quickActions(cleanSettings({ features: { customQuickButton: true } }))).toEqual(['quickFind']);
    expect(quickActions(cleanSettings({ features: { customQuickButton: true }, quickButton: ['quickEvent', 'pasteText', 'bogus'] })))
      .toEqual(['pasteText', 'quickEvent']);
  });

  it('the master switch turns everything off and remembers it all (tracker 1)', () => {
    const on = cleanSettings({ features: { customQuickButton: true, sideMenu: true }, quickButton: ['pasteText'] });
    const off = cleanSettings({ ...on, paused: true });
    expect(isOn(off, 'sideMenu')).toBe(false);
    expect(quickActions(off)).toEqual(['quickFind']);
    expect(menuPages(off, 'side')).toBeUndefined();
    expect(cleanSettings({ ...off, paused: false })).toEqual(on);
  });

  it('gives each menu its ticked pages, in order, with their names (tracker 15)', () => {
    const settings = cleanSettings({ features: { customNav: true }, nav: [{ id: 'venues', label: ' Places ' }, { id: 'venues' }, { id: 'nope' }, { id: 'home', bottom: false }] });
    expect(settings.nav).toHaveLength(7);
    expect(menuPages(settings, 'bottom')!.slice(0, 2)).toEqual([{ id: 'venues', label: 'Places' }, { id: 'friends', label: undefined }]);
    expect(menuPages(settings, 'bottom')!.some(page => page.id === 'home')).toBe(false);
    expect(menuPages(settings, 'side')).toBeUndefined();
    const none = cleanSettings({ ...settings, nav: settings.nav.map(item => ({ ...item, bottom: false })) });
    expect(menuPages(none, 'bottom')).toBeUndefined();
  });

  it('fills date and time tokens for events', () => {
    expect(renderLayout('{name}\n{date} {time}\n{link}', { name: 'Xmas', date: 'Sat 19 Dec', time: '2:00 pm – 6:00 pm', link: 'https://x.test' }))
      .toBe('Xmas\nSat 19 Dec 2:00 pm – 6:00 pm\nhttps://x.test');
  });
});
