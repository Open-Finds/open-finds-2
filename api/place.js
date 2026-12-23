import { loadPlace, validId } from './_recommendation.js';
import { sendSharePage } from './_page.js';
import { placePath, postFromParam } from '../src/lib/publicRecommendation.js';

/**
 * /place/<id>: the shareable address of a saved venue's page. It gives chat
 * apps a preview and opens the page in the app (/#/place/<id>), which also
 * explains a venue that is gone.
 */
export default async function handler(req, res) {
  const id = req.query.id;
  const found = await loadPlace(id);
  // Only a well-formed id and post address go into the page or its script.
  const app = validId(id) ? '/#' + placePath(id, postFromParam(req.query.post)) : '/';
  if (found.error) return sendSharePage(res, { status: found.error.status, message: found.error.message, app });
  return sendSharePage(res, {
    venue: found.venue, origin: found.origin, path: '/place/' + id, image: '/api/venue-image?place=' + id, app,
  });
}
