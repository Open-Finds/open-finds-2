import { Resvg } from '@resvg/resvg-js';
import jpeg from 'jpeg-js';
import { loadPlace, loadRecommendation, loadPhoto } from './_recommendation.js';

const WIDTH = 1200;
const HEIGHT = 630;
// Chat apps, WhatsApp especially, may leave out a large preview picture.
const MAX_BYTES = 300_000;
const QUALITIES = [82, 70, 60, 50];

/** Category backgrounds, in the app's orange, violet and cyan. One per saved venue type. */
const CATEGORY = {
  food: ['#F2672A', '#F9A03C'],
  dessert: ['#E8498F', '#F2672A'],
  bar: ['#6B3FD9', '#E8498F'],
  activity: ['#1AA7C9', '#6B3FD9'],
};

/**
 * The picture as a JPEG: the venue's photo filling it, or else a category
 * background. No words: chat apps print the name and address underneath. At the
 * best quality that keeps it under MAX_BYTES, or else the lowest.
 */
export async function renderCard({ type, photo }) {
  const [from, to] = CATEGORY[type] ?? CATEGORY.food;
  // `photo` is a base64 data address built by loadPhoto. One that can't be read leaves the background showing.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
    `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>` +
    '<rect width="100%" height="100%" fill="url(#g)"/>' +
    '<g fill="#fff" fill-opacity="0.14"><circle cx="140" cy="100" r="260"/><circle cx="960" cy="510" r="320"/><circle cx="975" cy="135" r="75"/></g>' +
    (photo ? `<image href="${photo}" width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="xMidYMid slice"/>` : '') +
    '</svg>';
  const { pixels, width, height } = new Resvg(svg).render();
  let picture;
  for (const quality of QUALITIES) {
    picture = jpeg.encode({ data: pixels, width, height }, quality).data;
    if (picture.length <= MAX_BYTES) break;
  }
  return picture;
}

/**
 * The preview picture for a shared link. `id` is a recommendation (Quick Share),
 * `place` a saved venue (the venue page).
 */
export default async function handler(req, res) {
  const { id, place } = req.query;
  const found = place ? await loadPlace(place) : await loadRecommendation(id);
  if (found.error) return res.status(found.error.status).send(found.error.message);
  const { venue } = found;
  try {
    const photo = await loadPhoto(venue.photo_url);
    // A photo the renderer can't read still gets a picture.
    const body = await renderCard({ type: venue.type, photo }).catch((error) => {
      if (!photo) throw error;
      return renderCard({ type: venue.type });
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
