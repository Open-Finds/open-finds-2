import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { fixedMode, LOOK_STORAGE_KEY, LOOKS, lookFor } from '../lib/looks';
import { AppearanceCard, LookPicker } from './LookPicker';
import { QuokkaLoading } from './Quokka';
import { ThemeProvider, ThemeSwitch } from './ThemeProvider';

beforeEach(() => localStorage.clear());
const picker = () => render(<ThemeProvider><LookPicker /><ThemeSwitch /><QuokkaLoading /></ThemeProvider>);
const option = (name: string) => screen.getByRole('radio', { name: new RegExp(name) });

it('offers the seven themes, starting on Graffiti with its light and dark switch', () => {
  picker();
  for (const look of LOOKS) expect(option(look.name)).toBeEnabled();
  expect(LOOKS).toHaveLength(7);
  expect(option('Graffiti')).toBeChecked();
  expect(document.documentElement.dataset.look).toBe('graffiti');
  expect(screen.getByRole('radiogroup', { name: 'Light or dark' })).toBeInTheDocument();
});

it('changes the whole app at once, remembers it, and brings its own quokka and its one mode', async () => {
  localStorage.setItem('the-unsaved-theme', 'light');
  const { container } = picker();
  await userEvent.click(option('Pixel art'));
  expect(document.documentElement.dataset.look).toBe('pixel');
  expect(document.documentElement).toHaveClass('dark');
  expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe('pixel');
  expect(screen.queryByRole('radiogroup', { name: 'Light or dark' })).not.toBeInTheDocument();
  expect(container.querySelector('.quokka-search')).toHaveAttribute('src', '/brand/quokka/pixel-search.webp');

  // Back on Graffiti, the person's own light or dark choice is still there.
  await userEvent.click(option('Graffiti'));
  expect(document.documentElement).not.toHaveClass('dark');
  expect(container.querySelector('.quokka-search')).toHaveAttribute('src', '/brand/quokka/search.webp');
});

it('falls back to Graffiti for an unknown theme, and only Graffiti has light and dark', () => {
  expect(lookFor('nonsense').id).toBe('graffiti');
  expect(lookFor(null).id).toBe('graffiti');
  expect(LOOKS.filter(l => !fixedMode(l)).map(l => l.id)).toEqual(['graffiti']);
});

it('Settings keeps the themes folded away until the card is tapped, and says which one is on', () => {
  localStorage.setItem(LOOK_STORAGE_KEY, 'comic');
  const { container } = render(<ThemeProvider><AppearanceCard /></ThemeProvider>);
  expect(screen.getByText('Theme: Comic')).toBeInTheDocument();
  expect(screen.queryByRole('radiogroup', { name: 'Theme' })).not.toBeInTheDocument();
  const card = container.querySelector('details')!;
  card.open = true;
  fireEvent(card, new Event('toggle'));
  expect(option('Comic')).toBeChecked();
  card.open = false;
  fireEvent(card, new Event('toggle'));
  expect(screen.queryByRole('radiogroup', { name: 'Theme' })).not.toBeInTheDocument();
});
