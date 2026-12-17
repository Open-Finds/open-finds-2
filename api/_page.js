import { cleanVenueName, displayAddress } from '../src/lib/publicRecommendation.js';

export const escape = (text) => String(text).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

/**
 * The small page behind a shared link. Chat apps read its preview tags: the
 * picture, then the name and address, then the web address. People are sent
 * straight on to the venue page in the app (`app`, which must be built only
 * from a checked id). Without a venue, `message` says why.
 */
export function sendSharePage(res, { status = 200, venue, origin, path, image, app, unverified = false, message }) {
  let head = '<title>The Unsaved</title>';
  let body = '<p>' + escape(message ?? '') + '</p>';
  if (venue) {
    const name = escape(cleanVenueName(venue.name));
    const address = escape(displayAddress(venue.name, venue.address));
    const headline = address ? name + ' | ' + address : name;
    const title = headline + (unverified ? ' (address not confirmed)' : '');
    const canonical = escape(origin + path);
    head = '<title>' + headline + '</title>' +
      '<meta property="og:type" content="website">' +
      '<meta property="og:site_name" content="The Unsaved">' +
      '<meta property="og:title" content="' + title + '">' +
      '<meta property="og:description" content="The Unsaved">' +
      // v changes when the picture's design does, so chat apps fetch it again.
      '<meta property="og:image" content="' + escape(origin + image + '&v=4') + '">' +
      '<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' +
      '<meta property="og:image:alt" content="' + name + '">' +
      '<meta name="twitter:card" content="summary_large_image">' +
      '<meta property="og:url" content="' + canonical + '">' +
      '<link rel="canonical" href="' + canonical + '">';
    body = '<h1>' + name + '</h1><p>' + address + '</p>' +
      (unverified ? '<p>Address not confirmed on Google Maps. Check it before you go.</p>' : '');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).send(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' + head +
    '<style>body{background:#f8fafc;color:#15202b;font:1rem system-ui,sans-serif;margin:0}main{max-width:36rem;margin:3rem auto;padding:1.5rem}a{color:#153a7b}</style>' +
    '</head><body><main><p>The Unsaved</p>' + body + '<p><a href="' + app + '">Open in The Unsaved</a></p></main>' +
    '<script>location.replace(' + JSON.stringify(app) + ')</script></body></html>',
  );
}

// An event with no date yet; the same as NO_DATE in src/lib/noDate.ts.
const NO_DATE = '2099-12-31';

/** "Sat 13 Dec · 6:00 PM" from a plan's date and its first stop's time. */
export function eventWhen(date, time) {
  const day = date === NO_DATE ? 'Date to be decided' : /^\d{4}-\d{2}-\d{2}$/.test(String(date))
    ? new Date(date + 'T00:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(/,/g, '')
    : '';
  const match = String(time ?? '').match(/^(\d{1,2}):(\d{2})/);
  const clock = match ? `${(Number(match[1]) % 12) || 12}:${match[2]} ${Number(match[1]) >= 12 ? 'PM' : 'AM'}` : '';
  return [day, clock].filter(Boolean).join(' · ');
}

/**
 * The small page behind an event link (/e/<id>, founder 8 Dec). Chat apps show
 * its picture (the event's cover photo, or the default friends artwork), the
 * event's name, and the date and time. A private event shows none of that,
 * because a link can be forwarded to anyone. People are sent straight on to the
 * event in the app (`app`, built only from a checked id).
 */
export function sendEventPage(res, { status = 200, event, origin, path, image, app, message }) {
  let head = '<title>The Unsaved</title>';
  let body = '<p>' + escape(message ?? '') + '</p>';
  if (event) {
    const name = event.private ? "You're invited 💌" : escape(event.plan.title) + (event.plan.canceled ? ' (cancelled)' : ' — you in?');
    const line = event.private ? 'A private event on The Unsaved' : escape(eventWhen(event.plan.date, event.time) || 'The Unsaved');
    const canonical = escape(origin + path);
    head = '<title>' + name + '</title>' +
      '<meta property="og:type" content="website">' +
      '<meta property="og:site_name" content="The Unsaved">' +
      '<meta property="og:title" content="' + name + '">' +
      '<meta property="og:description" content="' + line + '">' +
      '<meta property="og:image" content="' + escape(origin + image) + '">' +
      '<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' +
      '<meta property="og:image:alt" content="' + (event.private ? 'Friends getting together' : escape(event.plan.title)) + '">' +
      '<meta name="twitter:card" content="summary_large_image">' +
      '<meta property="og:url" content="' + canonical + '">' +
      '<link rel="canonical" href="' + canonical + '">';
    body = '<h1>' + name + '</h1><p>' + line + '</p>';
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).send(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' + head +
    '<style>body{background:#f8fafc;color:#15202b;font:1rem system-ui,sans-serif;margin:0}main{max-width:36rem;margin:3rem auto;padding:1.5rem}a{color:#153a7b}</style>' +
    '</head><body><main><p>The Unsaved</p>' + body + '<p><a href="' + app + '">Open in The Unsaved</a></p></main>' +
    '<script>location.replace(' + JSON.stringify(app) + ')</script></body></html>',
  );
}
