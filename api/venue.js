import { loadRecommendation, isUnverified } from './_recommendation.js';
import { sendSharePage } from './_page.js';

/**
 * /venue/<id> (and /v/<id>): a Quick Share link. It gives chat apps a preview
 * and opens the same venue page in the app (/#/venue/<id>).
 */
export default async function handler(req, res) {
  const id = req.query.id;
  // Refuses an id that isn't well formed, so only a checked one reaches the page.
  const found = await loadRecommendation(id);
  if (found.error) return res.status(found.error.status).send(found.error.message);
  const unverified = isUnverified(req);
  try {
    return sendSharePage(res, {
      venue: found.venue, origin: found.origin, path: '/venue/' + id, image: '/api/venue-image?id=' + id,
      app: '/#/venue/' + id + (unverified ? '?u=1' : ''), unverified,
    });
  } catch {
    return res.status(503).send('Venue recommendations are unavailable');
  }
}
