import { beforeEach, describe, expect, it } from 'vitest';
import { forgetPlace, placeToRestore, rememberPlace, RESTORE_WINDOW_MS } from './lastPlace';

describe('lastPlace', () => {
  beforeEach(() => window.localStorage.clear());

  it('reopens the tab the user left a few minutes ago', () => {
    rememberPlace({ view: 'venues', dashboardId: null }, 1_000);
    expect(placeToRestore(1_000 + 5 * 60_000)).toEqual({ view: 'venues', dashboardId: null });
  });

  it('keeps the open plan on the Events tab only', () => {
    rememberPlace({ view: 'events', dashboardId: 'plan-1' }, 1_000);
    expect(placeToRestore(2_000)).toEqual({ view: 'events', dashboardId: 'plan-1' });
    rememberPlace({ view: 'friends', dashboardId: 'plan-1' }, 1_000);
    expect(placeToRestore(2_000)).toEqual({ view: 'friends', dashboardId: null });
  });

  it('keeps the unfinished plan open in Create plan, and only there', () => {
    rememberPlace({ view: 'planner', dashboardId: null, draftId: 'd1' }, 1_000);
    expect(placeToRestore(2_000)).toEqual({ view: 'planner', dashboardId: null, draftId: 'd1' });
    rememberPlace({ view: 'venues', dashboardId: null, draftId: 'd1' }, 1_000);
    expect(placeToRestore(2_000)?.draftId).toBeUndefined();
  });

  it('starts on Home after a long break, for Home itself, or when nothing was kept', () => {
    expect(placeToRestore()).toBeNull();
    rememberPlace({ view: 'venues', dashboardId: null }, 1_000);
    expect(placeToRestore(1_000 + RESTORE_WINDOW_MS + 1)).toBeNull();
    rememberPlace({ view: 'home', dashboardId: null }, 1_000);
    expect(placeToRestore(2_000)).toBeNull();
  });

  it('ignores damaged or unknown entries, and forgets on request', () => {
    window.localStorage.setItem('unsaved:last-place', '{not json');
    expect(placeToRestore()).toBeNull();
    window.localStorage.setItem('unsaved:last-place', JSON.stringify({ view: 'admin', at: Date.now() }));
    expect(placeToRestore()).toBeNull();
    rememberPlace({ view: 'venues', dashboardId: null });
    forgetPlace();
    expect(placeToRestore()).toBeNull();
  });
});
