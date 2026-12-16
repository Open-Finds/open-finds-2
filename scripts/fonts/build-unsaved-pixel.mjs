// Builds src/assets/fonts/unsaved-pixel.ttf, the Pixel art theme's heading letters. Drawn for The Unsaved, no other font used.
// Run: node scripts/fonts/build-unsaved-pixel.mjs
// Each letter is 7 rows (9 with a tail), one base-32 digit per row: its five bits are the five pixels.
import { writeFileSync } from 'node:fs';

const DRAWN = `A ehhvhhh B uhhuhhu C ehggghe D uhhhhhu E vgguggv F vgguggg G ehgnhhf H hhhvhhh I e44444e J 72222ic K hikokih L ggggggv M hrllhhh
N hhpljhh O ehhhhhe P uhhuggg Q ehhhlid R uhhukih S fgge11u T v444444 U hhhhhhe V hhhhha4 W hhhllla X hha4ahh Y hhha444 Z v1248gv
0 ehjlphe 1 4c4444e 2 eh1248v 3 v2421he 4 26aiv22 5 vgu11he 6 68guhhe 7 v124888 8 ehhehhe 9 ehhf12c
a 00e1fhf b ggmphhu c 00egghe d 11djhhf e 00ehvge f 698s888 g 00fhhhf1e h ggmphhh i 40c444e j 2062222ic k ggikoki l c44444e m 00qllhh
n 00mphhh o 00ehhhe p 00uhhhugg q 00fhhhf11 r 00mpggg s 00ege1u t 88s8896 u 00hhhjd v 00hhha4 w 00hhlla x 00ha4ah y 00hhhhf1e z 00v248v
! 4444404 . 00000cc , 00000c48 : 0cc0cc0 ; 0cc0c48 ' 4480000 ’ 4480000 ‘ 8440000 " aa00000 “ aa00000 ” aa00000 - 000v000 – 000v000 — 000v000 & cik8lid ? eh12404
/ 01248g0 ( 2488842 ) 8422248 + 044v440 # aavavaa % op248j3 @ eh1dlle * 04lel40 … 000000l · 000cc00 • 0eeee00 $ 4fke5u4 = 00v0v00`;
const rows = (code) => [...code].map(c => parseInt(c, 32));
// A glyph is a list of [row, bits]; row 0 is the top of a capital, 6 sits on the line.
const glyphs = new Map(DRAWN.trim().split(/\s+/).reduce((all, part, i, list) => i % 2 ? [...all, [list[i - 1], rows(part).map((bits, row) => [row, bits])]] : all, []));
const MARKS = { '\u0301': [2, 4], '\u0300': [8, 4], '\u0302': [4, 10], '\u0308': [10, 0], '\u0303': [13, 22], '\u030a': [4, 4] };
for (const base of 'aeiounyAEIOUNY') for (const [mark, [top, low]] of Object.entries(MARKS)) {
  const letter = (base + mark).normalize('NFC');
  if (letter.length !== 1) continue;
  const at = base === base.toLowerCase() ? -1 : -3;
  const body = glyphs.get(base).filter(([row]) => base !== 'i' || row > 1);
  glyphs.set(letter, [[at, top], [at + 1, low], ...body]);
}
for (const base of 'cC') glyphs.set((base + '\u0327').normalize('NFC'), [...glyphs.get(base), [7, 4], [8, 8]]);

const PX = 100;
const u16 = (...n) => { const b = Buffer.alloc(n.length * 2); n.forEach((v, i) => b.writeUInt16BE(v & 0xffff, i * 2)); return b; };
const u32 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);

function outline(pixels) {
  const runs = [];
  let left = 5, right = 0;
  for (const [row, bits] of pixels) for (let x = 0; x < 5; x++) {
    if (!(bits >> (4 - x) & 1)) continue;
    const start = x;
    while (x < 4 && bits >> (3 - x) & 1) x++;
    runs.push([row, start, x + 1]); left = Math.min(left, start); right = Math.max(right, x + 1);
  }
  if (!runs.length) return { data: Buffer.alloc(0), advance: 4 * PX, points: 0, contours: 0 };
  const xs = [], ys = [], ends = [];
  for (const [row, a, b] of runs) {
    const x0 = (a - left) * PX, x1 = (b - left) * PX, y1 = (7 - row) * PX, y0 = y1 - PX;
    xs.push(x0, x0, x1, x1); ys.push(y0, y1, y1, y0); ends.push(xs.length - 1); // clockwise
  }
  const delta = (list) => list.map((v, i) => v - (i ? list[i - 1] : 0));
  const data = pad(Buffer.concat([u16(ends.length, 0, Math.min(...ys), Math.max(...xs), Math.max(...ys)), u16(...ends), u16(0),
    Buffer.alloc(xs.length, 1), u16(...delta(xs)), u16(...delta(ys))]));
  return { data, advance: (right - left + 1) * PX, points: xs.length, contours: ends.length };
}

const chars = [...glyphs.keys(), ' ', '\u00a0'].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
const shapes = [outline([[0, 31], [1, 17], [2, 17], [3, 17], [4, 17], [5, 17], [6, 31]]), ...chars.map(c => outline(glyphs.get(c) ?? []))];
const count = shapes.length;
const loca = [0]; shapes.forEach(s => loca.push(loca.at(-1) + s.data.length));
const segments = [...chars.map((c, i) => [c.codePointAt(0), i + 1]), [0xffff, 0]];
const n = segments.length, power = 2 ** Math.floor(Math.log2(n));
const cmapBody = Buffer.concat([u16(n * 2, power * 2, Math.log2(power), (n - power) * 2), u16(...segments.map(s => s[0])), u16(0), u16(...segments.map(s => s[0])),
  u16(...segments.map(([code, glyph]) => code === 0xffff ? 1 : glyph - code)), u16(...segments.map(() => 0))]);
const names = [[1, 'Unsaved Pixel'], [2, 'Regular'], [3, 'Unsaved Pixel 1'], [4, 'Unsaved Pixel'], [5, 'Version 1.0'], [6, 'UnsavedPixel']].map(([id, text]) => [id, Buffer.from(text, 'utf16le').swap16()]);
let at = 0;
const nameRecords = names.map(([id, text]) => { const r = u16(3, 1, 0x409, id, text.length, at); at += text.length; return r; });
const max = (key) => Math.max(...shapes.map(s => s[key]));
const tables = {
  'OS/2': Buffer.concat([u16(4, 500, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), Buffer.alloc(10), u32(3, 0, 0, 0), Buffer.from('UNSV'),
    u16(0x40, 0x20, 0x2026, 800, -200, 0, 1000, 200), u32(1, 0), u16(500, 700, 0, 32, 1)]),
  cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), u16(4, cmapBody.length + 6, 0), cmapBody]),
  glyf: Buffer.concat(shapes.map(s => s.data)),
  head: Buffer.concat([u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(0, 1000), u32(0, 0, 0, 0), u16(0, -200, 500, 1000, 0, 8, 2, 1, 0)]),
  hhea: Buffer.concat([u32(0x10000), u16(800, -200, 200, max('advance'), 0, 0, 500, 1, 0, 0, 0, 0, 0, 0, 0, count)]),
  hmtx: u16(...shapes.flatMap(s => [s.advance, 0])),
  loca: u32(...loca),
  maxp: Buffer.concat([u32(0x10000), u16(count, max('points'), max('contours'), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)]),
  name: Buffer.concat([u16(0, names.length, 6 + names.length * 12), ...nameRecords, ...names.map(t => t[1])]),
  post: u32(0x30000, 0, 0, 0, 0, 0, 0, 0),
};
const sum = (b) => { let s = 0; const p = pad(b); for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s; };
const list = Object.entries(tables), p2 = 2 ** Math.floor(Math.log2(list.length));
let offset = 12 + list.length * 16;
const directory = [u32(0x10000), u16(list.length, p2 * 16, Math.log2(p2), (list.length - p2) * 16)];
for (const [tag, data] of list) { directory.push(Buffer.from(tag.padEnd(4)), u32(sum(data), offset, data.length)); offset += pad(data).length; }
const font = Buffer.concat([...directory, ...list.map(([, data]) => pad(data))]);
const headAt = font.readUInt32BE(12 + list.findIndex(([tag]) => tag === 'head') * 16 + 8);
font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, headAt + 8);
writeFileSync('src/assets/fonts/unsaved-pixel.ttf', font);
console.log(`${count} letters, ${font.length} bytes`);
