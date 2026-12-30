/**
 * The app's themes (founder, 16 Dec 2026). A theme changes colours, textures, lettering, edges and artwork, never the layout.
 * In code a theme is a "look", because "theme" already means light or dark here (ThemeProvider).
 *
 * The chosen look is `data-look` on <html>; its styles are in looks.css and its pictures in public/brand (looks, quokka).
 * Simple is what everyone starts on (founder, 26 Dec 2026): plain backgrounds, orange as the one colour, and photos for the rest.
 * Only Simple and Graffiti have light and dark; every other look has one fixed mode, which index.html also lists.
 */
import { THEMES_ENABLED } from './features';

export type LookId = 'simple' | 'graffiti' | 'paper' | 'comic' | 'collage' | 'poster' | 'cartoon' | 'pixel';
export type Look = {
  id: LookId; name: string; hint: string;
  /** 'both' follows the light, dark or system switch. */
  mode: 'both' | 'light' | 'dark';
  /** Small picture for the picker. */
  preview?: string;
};

export const LOOKS: Look[] = [
  { id: 'simple', name: 'Simple', hint: 'Your photos stand out', mode: 'both' },
  { id: 'graffiti', name: 'Graffiti', hint: 'The original', mode: 'both' },
  { id: 'paper', name: 'Paper cutout', hint: 'Torn paper layers', mode: 'light', preview: '/brand/looks/paper.webp' },
  { id: 'comic', name: 'Comic', hint: 'Bold ink and dots', mode: 'light', preview: '/brand/looks/comic.webp' },
  { id: 'collage', name: 'Photo collage', hint: 'Like a city magazine', mode: 'light', preview: '/brand/looks/collage.webp' },
  { id: 'poster', name: 'Travel poster', hint: 'Vintage Sydney print', mode: 'light', preview: '/brand/looks/poster.webp' },
  { id: 'cartoon', name: 'Cartoon', hint: 'Sunset on the harbour', mode: 'dark', preview: '/brand/looks/cartoon.webp' },
  { id: 'pixel', name: 'Pixel art', hint: 'Retro game night', mode: 'dark', preview: '/brand/looks/pixel.webp' },
];

export const LOOK_STORAGE_KEY = 'the-unsaved-look';

/** The look to show for a stored id: Simple when it is unknown, and always while the themes are off. */
export const lookFor = (id: string | null | undefined): Look => (THEMES_ENABLED && LOOKS.find(look => look.id === id)) || LOOKS[0];

/** Light or dark when the look has only one; undefined when the person's own switch decides. */
export const fixedMode = (look: Look): 'light' | 'dark' | undefined => look.mode === 'both' ? undefined : look.mode;

/** The quokka drawn in that look: waving (Home) or searching (loading). */
export const quokkaArt = (id: LookId, pose: 'wave' | 'search') => `/brand/quokka/${id === 'graffiti' || id === 'simple' ? '' : `${id}-`}${pose}.webp`;
