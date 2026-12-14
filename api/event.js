import { loadEvent, validId } from './_recommendation.js';
import { sendEventPage } from './_page.js';

/**
 * /e/<id>: an event's share link. It gives chat apps a preview (the event's
 * photo, name, date and time; nothing for a private event) and opens the
 * event in the app (/#/plan/<id>/rsvp).
 */
export default async function handler(req, res) {
  const id = req.query.id;
  // Only a well-formed id goes into the page or its script.
  const app = validId(id) ? '/#/plan/' + id + '/rsvp' : '/';
  const found = await loadEvent(id);
  if (found.error) return sendEventPage(res, { status: found.error.status, message: found.error.message, app });
  // The photo's file name changes with every new photo, so chat apps fetch the new picture.
  const cover = !found.event.private && typeof found.event.plan.cover_url === 'string' ? found.event.plan.cover_url.split('/').pop() : '';
  const version = (cover ?? '').replace(/[^\w.-]/g, '').slice(0, 64) || 'default';
  return sendEventPage(res, {
    event: found.event, origin: found.origin, path: '/e/' + id, app,
    image: '/api/event-image?id=' + id + '&v=' + version,
  });
}
