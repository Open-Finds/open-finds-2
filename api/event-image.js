import { Resvg } from '@resvg/resvg-js';
import jpeg from 'jpeg-js';
import { eventPhoto, loadEvent, loadPhoto } from './_recommendation.js';

const WIDTH = 1200;
const HEIGHT = 630;
// Chat apps, WhatsApp especially, may leave out a large preview picture.
const MAX_BYTES = 300_000;
const QUALITIES = [82, 70, 60, 50];

/**
 * The app's default event cover (friends around a table under string lights,
 * the same drawing as EventCover's FriendsTogether), in the app's colours.
 */
function friendsTogether() {
  const lights = [30, 80, 130, 180, 230, 280, 330, 380]
    .map((x, i) => `<circle cx="${x}" cy="${18 + (i % 2 ? 14 : 8)}" r="5" fill="${i % 2 ? '#F9A03C' : '#F2672A'}"/>`).join('');
  const people = [[105, '#F2672A'], [170, '#2F80ED'], [235, '#6B3FD9'], [300, '#1E9E63']]
    .map(([x, fill]) => `<g fill="${fill}"><circle cx="${x}" cy="82" r="17"/><rect x="${x - 26}" y="104" width="52" height="46" rx="22"/></g>`).join('');
  const drinks = [138, 202, 268]
    .map((x) => `<rect x="${x - 6}" y="110" width="12" height="18" rx="3" fill="#fff" stroke="#9aa3ad" stroke-width="1.5"/><rect x="${x - 5}" y="116" width="10" height="11" rx="2" fill="#F9A03C" fill-opacity="0.7"/>`).join('');
  return `<svg viewBox="0 0 400 180" width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="xMidYMid slice">` +
    '<path d="M0 18 Q100 48 200 22 T400 20" fill="none" stroke="#e3e6ea" stroke-width="2"/>' + lights + people +
    '<rect x="60" y="128" width="280" height="14" rx="7" fill="#fff" stroke="#e3e6ea" stroke-width="2"/>' +
    '<rect x="70" y="142" width="10" height="38" fill="#e3e6ea"/><rect x="320" y="142" width="10" height="38" fill="#e3e6ea"/>' + drinks +
    '</svg>';
}

/** The picture as a JPEG: the event's photo filling it, or the default artwork. No words: chat apps print the name underneath. */
export async function renderEventCard({ photo } = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
    '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF4EC"/><stop offset="1" stop-color="#F1ECFF"/></linearGradient>' +
    '<rect width="100%" height="100%" fill="url(#g)"/>' +
    (photo ? `<image href="${photo}" width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="xMidYMid slice"/>` : friendsTogether()) +
    '</svg>';
  const { pixels, width, height } = new Resvg(svg).render();
  let picture;
  for (const quality of QUALITIES) {
    picture = jpeg.encode({ data: pixels, width, height }, quality).data;
    if (picture.length <= MAX_BYTES) break;
  }
  return picture;
}

/** The preview picture for an event link. A private event always gets the default artwork. */
export default async function handler(req, res) {
  const found = await loadEvent(req.query.id);
  if (found.error) return res.status(found.error.status).send(found.error.message);
  try {
    const photo = found.event.private ? null : await loadPhoto(found.event.plan.cover_url, eventPhoto);
    // A photo the renderer can't read still gets a picture.
    const body = await renderEventCard({ photo }).catch((error) => {
      if (!photo) throw error;
      return renderEventCard();
    });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(body);
  } catch {
    return res.status(503).send('Event image is unavailable');
  }
}
