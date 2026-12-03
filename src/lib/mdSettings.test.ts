import { describe, expect, it, beforeEach } from 'vitest';
import {
  DEFAULT_LAYOUT, allLayouts, cleanSettings, dropPendingShare, exportSettings, importSettings, isOn, keepPendingShare,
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
    const settings = { features: { advancedQuickShare: true }, layouts: [{ id: 'a', name: 'Short', template: '{name} {link}' }] };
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
});
