import { createContext, useContext } from 'react';
import type { SavedVenue } from './supabase';

/** Where a person's page can take me, from wherever the friends list was opened (Home, Discover or You). */
export type PeopleActions = { /** A plan with this friend. */ onPlanWith: (friendId: string) => void; onPlanPlace: (venue: SavedVenue) => void; onAlbum: (id: string) => void };
export const PeopleContext = createContext<PeopleActions>({ onPlanWith: () => {}, onPlanPlace: () => {}, onAlbum: () => {} });
export const usePeople = () => useContext(PeopleContext);

/** One row a pair: when it is there already, one of them asked or said no before, and only whoever was asked can change that. */
export const askProblem = (e: unknown) => (e as { code?: string } | null)?.code === '23505' ? 'One of you has asked already, or said no before. Ask them to add you instead.' : 'That did not work. Check your connection and try again.';
