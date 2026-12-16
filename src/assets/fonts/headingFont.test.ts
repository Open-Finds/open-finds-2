import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/theme.css', 'utf8');
const looks = readFileSync('src/looks.css', 'utf8');

it('graffiti headings ask for bold, so characters from the phone’s own font are not thin', () => {
  const face = css.match(/@font-face \{ font-family:'Unsaved Brush';[^}]*\}/)?.[0];
  // One weight claiming the whole range: without it the browser smears the graffiti to fake a bold.
  expect(face).toContain('font-weight:100 900');
  expect(looks).toMatch(/font-family:var\(--look-title\); font-weight:800;/);
});

it('every heading takes the theme’s font from one rule, Home’s greeting included (founder, 16 Dec)', () => {
  const rule = looks.match(/:root :is\(([^)]*)\) \{ font-family:var\(--look-title\)/)?.[1].split(',');
  expect(rule).toEqual(expect.arrayContaining(['h1', 'h2', 'h3', 'h4', '.page-title', '.text-heading', '.reference-venue-name']));
  // The default comes before the themes, or it would replace theirs.
  expect(looks.indexOf(":root { --look-title:'Unsaved Brush'")).toBeGreaterThan(-1);
  expect(looks.indexOf(":root { --look-title:'Unsaved Brush'")).toBeLessThan(looks.indexOf("[data-look='paper'] {"));
  // Nothing else sets a heading's font.
  const others = readdirSync('src').filter((f) => f.endsWith('.css')).flatMap((f) => readFileSync(`src/${f}`, 'utf8').split('\n'))
    .filter((line) => /font-family:\s*'Unsaved (Brush|Pixel)'/.test(line) && !line.startsWith('@font-face') && !line.startsWith('.look-sample-graffiti'));
  expect(others).toEqual([]);
});

/** The characters a TrueType file has, read from its format 4 table. */
function letters(file: string) {
  const b = readFileSync(file);
  let cmap = 0;
  for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = b.readUInt32BE(20 + i * 16);
  const table = cmap + b.readUInt32BE(cmap + 8), count = b.readUInt16BE(table + 6) / 2, found = new Set<number>();
  for (let i = 0; i < count; i++) for (let c = b.readUInt16BE(table + 16 + count * 2 + i * 2); c <= b.readUInt16BE(table + 14 + i * 2) && c < 0xffff; c++) found.add(c);
  return found;
}

it('Pixel art has every Vietnamese letter, so a name is never in two fonts (founder, 16 Dec)', () => {
  const have = letters('src/assets/fonts/unsaved-pixel.ttf');
  const name = 'Hương Phẩm Bánh Đá Cua đặc biệt Phở Quý Cơm Tấm Mỹ Tho';
  const vietnamese = Array.from({ length: 0x1ef9 - 0x1ea0 + 1 }, (_, i) => String.fromCodePoint(0x1ea0 + i));
  expect([...name.normalize('NFC'), ...vietnamese].filter((c) => !have.has(c.codePointAt(0)!))).toEqual([]);
});

it('the app’s own font has every Vietnamese letter too, for Paper, Comic, Cartoon and all body text (founder, 16 Dec)', () => {
  const index = readFileSync('src/index.css', 'utf8');
  const faces = [...index.matchAll(/@font-face \{[^}]*?fonts\/(bricolage-[\w-]+\.woff2)[^}]*?unicode-range: ([^;]+);/g)];
  expect(faces.map((face) => face[1])).toEqual(['bricolage-grotesque-latin-ext.woff2', 'bricolage-grotesque-vietnamese.woff2']);
  for (const [, file] of faces) expect(readFileSync(`src/assets/fonts/${file}`).toString('latin1', 0, 4)).toBe('wOF2');
  const ranges = faces[1][2].split(',').map((part) => part.trim().slice(2).split('-').map((hex) => parseInt(hex, 16)));
  const covered = (c: string) => ranges.some(([from, to = from]) => c.codePointAt(0)! >= from && c.codePointAt(0)! <= to);
  expect([...'ươẩệữđăĐƯƠ'].filter((c) => !covered(c))).toEqual([]);
});
