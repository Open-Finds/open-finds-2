import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { readGuestSave, readPublicVenue, sourceUrl, type PublicVenue } from '../lib/aiSave';
import { validRecommendationId } from '../lib/publicRecommendation.js';

const PLAN_KEY = 'unsaved:pending-venue-plan';

function originalLink(link: string | null) {
  try { return link ? sourceUrl(link) : null; } catch { return null; }
}

export function PendingVenuePlan({ onPlan }: { onPlan: (venue: PublicVenue) => void }) {
  const [id] = useState(() => {
    const queryId = new URLSearchParams(window.location.search).get('planVenue');
    if (validRecommendationId(queryId)) return queryId;
    try {
      const legacyId = sessionStorage.getItem(PLAN_KEY);
      return validRecommendationId(legacyId) ? legacyId : null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const handler = useRef(onPlan);
  handler.current = onPlan;
  const job = useRef<{ attempt: number; promise: Promise<PublicVenue> }>();
  useEffect(() => {
    if (!id) return;
    let active = true;
    if (job.current?.attempt !== attempt) job.current = { attempt, promise: (async () => {
      const venue = readGuestSave(id) ?? await readPublicVenue(id);
      if (!venue) throw new Error('Venue unavailable');
      return { ...venue, link: originalLink(venue.link) };
    })() };
    void job.current.promise.then(venue => {
      if (!active) return;
      try { sessionStorage.removeItem(PLAN_KEY); } catch { /* The current handoff can still proceed. */ }
      const url = new URL(window.location.href);
      if (url.searchParams.get('planVenue') === id) {
        url.searchParams.delete('planVenue');
        window.history.replaceState(window.history.state, '', url);
      }
      handler.current(venue);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [id, attempt]);
  return error ? <div role="alert" className="p-4">
    Could not open the venue in the planner.{' '}
    <Button size="sm" onClick={() => { setError(false); retry(value => value + 1); }}>Retry</Button>
  </div> : null;
}
