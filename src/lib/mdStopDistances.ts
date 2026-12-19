import { useState } from 'react';
import { geocodeAddress } from './apiKeys';
import { GeolocationFailure, locateUser, type Coord } from './geolocation';
import type { Stop } from './supabase';

export type StopDistanceState = {
  shown: boolean;
  /** From the stop before, or from where you are. */
  from: 'previous' | 'you';
  coords: Record<string, Coord | null>;
  you: Coord | null;
  busy: boolean;
  error: string;
};

export const NO_DISTANCES: StopDistanceState = { shown: false, from: 'previous', coords: {}, you: null, busy: false, error: '' };

/**
 * MD's Settings, tracker 36: distances on a plan. Nothing is looked up until Show distances is tapped, and each address
 * is looked up once (the app keeps what it found).
 */
export function useStopDistances(stops: Stop[]) {
  const [state, setState] = useState<StopDistanceState>(NO_DISTANCES);
  const show = async () => {
    setState(s => ({ ...s, shown: true, busy: true, error: '' }));
    const found: Record<string, Coord | null> = {};
    await Promise.all(stops.map(async s => { found[s.id] = s.address ? await geocodeAddress(s.address) : null; }));
    setState(s => ({ ...s, coords: found, busy: false, error: Object.values(found).some(Boolean) ? '' : "Couldn't find these addresses." }));
  };
  /** Tapping a distance switches between from the stop before and from where you are. */
  const toggle = async () => {
    if (state.from === 'you') { setState(s => ({ ...s, from: 'previous' })); return; }
    if (state.you) { setState(s => ({ ...s, from: 'you' })); return; }
    setState(s => ({ ...s, busy: true, error: '' }));
    try {
      const you = await locateUser();
      setState(s => ({ ...s, you, from: 'you', busy: false }));
    } catch (cause) {
      setState(s => ({ ...s, busy: false, error: cause instanceof GeolocationFailure ? cause.message : "Couldn't get your location." }));
    }
  };
  return { state, show, toggle, hide: () => setState(NO_DISTANCES) };
}

