import { useState } from 'react';

/**
 * How a list of venue cards is laid out (founder, 6 Dec): a sideways-scrolling
 * row by default, or one column, or two columns. Remembered per screen on this device.
 */
export type VenueLayout = 'row' | 'list' | 'grid';
export const VENUE_LAYOUTS: VenueLayout[] = ['row', 'list', 'grid'];

/** Classes for the list that holds the cards. */
export const venueLayoutClass: Record<VenueLayout, string> = {
  row: 'venue-row',
  list: 'grid grid-cols-1 gap-3',
  grid: 'grid grid-cols-2 gap-3',
};

export function useVenueLayout(screen: string): [VenueLayout, (layout: VenueLayout) => void] {
  const key = `unsaved:venue-layout:${screen}`;
  const [layout, setLayout] = useState<VenueLayout>(() => {
    try {
      const stored = localStorage.getItem(key);
      return VENUE_LAYOUTS.includes(stored as VenueLayout) ? (stored as VenueLayout) : 'row';
    } catch {
      return 'row';
    }
  });
  const change = (next: VenueLayout) => {
    setLayout(next);
    try { localStorage.setItem(key, next); } catch { /* optional */ }
  };
  return [layout, change];
}
