import { render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { LOOK_STORAGE_KEY } from '../lib/looks';
import { BrandWordmark } from './BrandWordmark';
import { THEME_STORAGE_KEY, ThemeProvider } from './ThemeProvider';

afterEach(() => localStorage.clear());

// White letters would vanish on light without their outline, and black ones on dark without their edge: each background has its own.
it.each([['simple', 'light', 'light'], ['simple', 'dark', 'dark'], ['comic', 'dark', 'dark'], ['pixel', 'light', 'light']])('with %s saved and %s chosen, shows the logo for %s', (look, theme, shown) => {
  localStorage.setItem(LOOK_STORAGE_KEY, look); localStorage.setItem(THEME_STORAGE_KEY, theme);
  render(<ThemeProvider><BrandWordmark className="" /></ThemeProvider>);
  // The other themes are off: one saved earlier no longer decides anything (founder, 30 Dec 2026).
  expect(document.documentElement.dataset.look).toBe('simple');
  expect(screen.getByAltText('The Unsaved')).toHaveAttribute('src', `/brand/logo-${shown}.svg`);
});
