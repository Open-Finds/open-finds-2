import { Blob as RealBlob } from 'node:buffer';
import { beforeEach, expect, it, vi } from 'vitest';
import { withoutPlace } from './video';

const box = (name: string, body: string) => {
  const bytes = new Uint8Array(8 + body.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  [...name + body].forEach((c, i) => { bytes[4 + i] = c.charCodeAt(0); });
  return String.fromCharCode(...bytes);
};
// The test browser's own Blob can't be read back in parts.
beforeEach(() => { vi.stubGlobal('Blob', RealBlob); });
const read = async (blob: Blob) => new TextDecoder('latin1').decode(await blob.arrayBuffer());
const file = (text: string, type = 'video/mp4') => new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type });

it('takes out where a video was filmed, and nothing else', async () => {
  const picture = box('mdat', 'frames +33.8688-151.2093/ stay as they are');
  const before = box('ftyp', 'isom') + box('moov', box('udta', box('\u00a9xyz', '-33.8688+151.2093+012.345/') + box('loci', '12345678secret'))) + picture;
  const after = await read(await withoutPlace(file(before)));
  expect(after).toHaveLength(before.length);
  expect(after).toContain('-00.0000+000.0000+000.000/');
  expect(after).not.toContain('secret');
  expect(after.endsWith(picture)).toBe(true);
  expect(after.startsWith(box('ftyp', 'isom'))).toBe(true);
});
it('leaves a broken or cut-off file whole', async () => {
  const odd = box('ftyp', 'isom') + '\0\0\0\x02moovxyz';
  expect(await read(await withoutPlace(file(odd)))).toBe(odd);
});
