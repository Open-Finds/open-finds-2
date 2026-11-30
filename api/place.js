import { loadPlace, googlePhoto, validId } from './_recommendation.js';
import { cleanVenueName } from '../src/lib/publicRecommendation.js';

const escape = (text) => String(text).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

/**
 * /place/<id>: the shareable address of a saved venue's page. Chat apps read the
 * preview tags here; people are sent straight on to the page in the app
 * (/#/place/<id>), which also explains a venue that is gone.
 */
export default async function handler(req, res) {
  const id = req.query.id;
  const found = await loadPlace(id);
  // Only a well-formed id goes into the page or its script.
  const app = validId(id) ? '/#/place/' + id : '/';
  const send = (status, head, body) => {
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
  };
  if (found.error) return send(found.error.status, '<title>The Unsaved</title>', '<p>' + escape(found.error.message) + '</p>');

  const { venue, origin } = found;
  const canonical = origin + '/place/' + id;
  const name = escape(cleanVenueName(venue.name));
  const address = escape(venue.address ?? '');
  // Matches Quick Share: chat apps show the title, not the description.
  const headline = address.trim() ? name + ' | ' + address : name;
  return send(200,
    '<title>' + headline + '</title>' +
    '<meta property="og:type" content="website">' +
    '<meta property="og:site_name" content="The Unsaved">' +
    '<meta property="og:title" content="' + headline + '">' +
    '<meta property="og:description" content="' + address + '">' +
    '<meta property="og:image" content="' + escape(origin + '/api/venue-image?place=' + id) + '">' +
    // Only the drawn card has a known size.
    (googlePhoto(venue.photo_url) ? '' : '<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">') +
    '<meta property="og:image:alt" content="' + name + '">' +
    '<meta name="twitter:card" content="summary_large_image">' +
    '<meta property="og:url" content="' + escape(canonical) + '">' +
    '<link rel="canonical" href="' + escape(canonical) + '">',
    '<h1>' + name + '</h1><p>' + address + '</p>');
}
