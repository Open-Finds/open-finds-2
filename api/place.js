import { loadPlace, openPlaceLink, validId } from './_recommendation.js';
import { sendSharePage } from './_page.js';
import { placeCode, placePath, postFromParam, publicPostLink, shortPlacePath } from '../src/lib/publicRecommendation.js';

/**
 * /p/<name>-<code>, and /place/<id> from before 30 Dec 2026: the shareable address of a venue's page. It gives chat
 * apps a preview and opens the page in the app (/#/place/<id>), which also explains a venue that is gone.
 */
export default async function handler(req, res) {
  let { id } = req.query, post = postFromParam(req.query.post), path = '/place/' + id, code = null;
  if (req.query.short !== undefined) {
    code = placeCode(req.query.short);
    const link = code ? await openPlaceLink(code) : { error: { status: 404, message: 'Venue not found' } };
    if (link.error) return sendSharePage(res, { status: link.error.status, message: link.error.message, app: '/' });
    id = link.id;
    post = publicPostLink(link.post);
  }
  const found = await loadPlace(id);
  // Only a well-formed id and post address go into the page or its script.
  const app = validId(id) ? '/#' + placePath(id, post) : '/';
  if (found.error) return sendSharePage(res, { status: found.error.status, message: found.error.message, app });
  // The words in a short link can be typed by anyone: the page's own address uses the real name.
  if (code) path = shortPlacePath(found.venue.name, code);
  return sendSharePage(res, {
    venue: found.venue, origin: found.origin, path, image: '/api/venue-image?place=' + id, app,
  });
}
