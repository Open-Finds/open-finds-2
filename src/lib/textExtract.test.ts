import { describe, expect, it } from 'vitest';
import { cleanExtraction, mapsLink } from './textExtract';

describe('pasted text extraction', () => {
  it('keeps the AI guess and drops anything malformed', () => {
    expect(cleanExtraction({
      title: 'Tongs & family Xmas', is_event: true, date: '2026-12-19', start_time: '14:00', end_time: '18:00',
      venue_name: 'Star Residence Apartment', address: '', category: 'other', notes: 'BYO',
    })).toMatchObject({ title: 'Tongs & family Xmas', isEvent: true, date: '2026-12-19', startTime: '14:00', endTime: '18:00', venueName: 'Star Residence Apartment', notes: 'BYO' });
    expect(cleanExtraction({ date: '19/12', start_time: '2pm', venue_name: 'Cafe' })).toMatchObject({ title: 'Cafe', date: '', startTime: '', isEvent: false });
    expect(cleanExtraction(null).title).toBe('');
  });

  it('builds a Maps search link as the saved venue source', () => {
    expect(mapsLink('Star Residence', 'Pyrmont')).toBe('https://www.google.com/maps/search/?api=1&query=Star%20Residence%2C%20Pyrmont');
  });
});
