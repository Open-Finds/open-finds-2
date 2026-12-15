import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/theme.css', 'utf8');

it('graffiti headings ask for bold, so characters from the phone’s own font are not thin', () => {
  const face = css.match(/@font-face \{ font-family:'Unsaved Brush';[^}]*\}/)?.[0];
  // One weight claiming the whole range: without it the browser smears the graffiti to fake a bold.
  expect(face).toContain('font-weight:100 900');
  const headings = css.match(/font-family:'Unsaved Brush','Bricolage Grotesque',sans-serif; font-weight:\d+/g) ?? [];
  expect(headings).toHaveLength(4);
  expect(headings.every((rule) => rule.endsWith('font-weight:800'))).toBe(true);
});
