import { readFileSync } from 'node:fs';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import jpeg from 'jpeg-js';
import { loadPlace, loadRecommendation, isUnverified, loadPhoto } from './_recommendation.js';
import { cleanVenueName } from '../src/lib/publicRecommendation.js';

const WIDTH = 1200;
const HEIGHT = 630;
const PICTURE = 420;
// Chat apps, WhatsApp especially, may leave out a large preview picture.
const MAX_BYTES = 300_000;
const QUALITIES = [82, 70, 60, 50];

// The app's own typeface (SIL Open Font License, see api/_fonts), read once per server instance.
const font = file => readFileSync(new URL('./_fonts/' + file, import.meta.url));
let fonts;
const loadFonts = () => (fonts ??= [
  { name: 'Bricolage Grotesque', data: font('bricolage-grotesque-latin-600-normal.woff'), weight: 600, style: 'normal' },
  { name: 'Bricolage Grotesque', data: font('bricolage-grotesque-latin-800-normal.woff'), weight: 800, style: 'normal' },
]);

/** The card as a JPEG: at the best quality that keeps it under MAX_BYTES, or else the lowest. */
export async function renderCard(venue) {
  const svg = await satori(card(venue), { width: WIDTH, height: HEIGHT, fonts: loadFonts() });
  const { pixels, width, height } = new Resvg(svg, { fitTo: { mode: 'width', value: WIDTH } }).render();
  let picture;
  for (const quality of QUALITIES) {
    picture = jpeg.encode({ data: pixels, width, height }, quality).data;
    if (picture.length <= MAX_BYTES) break;
  }
  return picture;
}

/** Category backgrounds, in the app's orange, violet and cyan. One per saved venue type. */
const CATEGORY = {
  food: { label: 'FOOD', from: '#F2672A', to: '#F9A03C' },
  dessert: { label: 'DESSERT', from: '#E8498F', to: '#F2672A' },
  bar: { label: 'DRINKS', from: '#6B3FD9', to: '#E8498F' },
  activity: { label: 'ACTIVITY', from: '#1AA7C9', to: '#6B3FD9' },
};

const h = (type, style, children) => ({ type, props: { style: { display: 'flex', ...style }, children } });
const clip = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);

export function card({ name, address, type, unverified, photo }) {
  const look = CATEGORY[type] ?? CATEGORY.food;
  const title = clip(name, 48);
  const size = title.length <= 28 ? 62 : title.length <= 38 ? 50 : 40;
  // The top: the venue's photo, or else a category background with the category in big letters.
  const picture = photo
    ? { type: 'img', props: { src: photo, width: WIDTH, height: PICTURE, style: { objectFit: 'cover' } } }
    : h('div', {
      height: PICTURE, width: '100%', position: 'relative', overflow: 'hidden',
      backgroundImage: `linear-gradient(120deg, ${look.from}, ${look.to})`,
    }, [
      h('div', { position: 'absolute', left: -120, top: -160, width: 520, height: 520, borderRadius: 260, background: 'rgba(255,255,255,0.14)' }, ''),
      h('div', { position: 'absolute', right: -80, bottom: -200, width: 640, height: 640, borderRadius: 320, background: 'rgba(255,255,255,0.12)' }, ''),
      h('div', { position: 'absolute', right: 150, top: 60, width: 150, height: 150, borderRadius: 75, background: 'rgba(255,255,255,0.18)' }, ''),
      h('div', {
        position: 'absolute', left: 56, bottom: 36, fontSize: 120, fontWeight: 800, letterSpacing: 6,
        color: 'rgba(255,255,255,0.88)',
      }, look.label),
    ]);
  return h('div', { width: WIDTH, height: HEIGHT, flexDirection: 'column', background: '#FFFFFF' }, [
    picture,
    // The name and address. "The Unsaved" and the web address come from the chat app, under the picture.
    h('div', { height: HEIGHT - PICTURE, flexDirection: 'column', justifyContent: 'center', padding: '0 56px' }, [
      h('div', { fontSize: size, fontWeight: 800, color: '#14161B', lineHeight: 1.1, whiteSpace: 'nowrap' }, title),
      h('div', { marginTop: 8, fontSize: 36, color: '#6B7280', lineHeight: 1.2 }, clip(address, unverified ? 56 : 104)),
      ...(unverified ? [h('div', { marginTop: 6, fontSize: 26, color: '#B45309' }, 'Address not confirmed')] : []),
    ]),
  ]);
}

/**
 * The preview picture for a shared link: the venue's photo (or a category background)
 * with its name and address. `id` is a recommendation (Quick Share), `place` a saved
 * venue (the venue page).
 */
export default async function handler(req, res) {
  const { id, place } = req.query;
  const found = place ? await loadPlace(place) : await loadRecommendation(id);
  if (found.error) return res.status(found.error.status).send(found.error.message);
  const { venue } = found;
  try {
    const details = {
      name: cleanVenueName(venue.name),
      address: String(venue.address ?? '').trim(),
      type: venue.type,
      unverified: isUnverified(req),
    };
    const photo = await loadPhoto(venue.photo_url);
    // A photo the renderer can't read still gets a card.
    const body = await renderCard({ ...details, photo }).catch((error) => {
      if (!photo) throw error;
      return renderCard(details);
    });
    res.setHeader('Content-Type', 'image/jpeg');
    // Kept briefly: the photo can change, and Google's photos aren't ours to keep.
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(body);
  } catch {
    return res.status(503).send('Venue image is unavailable');
  }
}
