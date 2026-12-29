import { recommendationOrigin, stagingSupabase } from './publicRecommendation.js';

export function shareRecommendationOrigin(): string | null {
  return recommendationOrigin(import.meta.env.VITE_SUPABASE_URL === stagingSupabase,
    import.meta.env.VITE_RECOMMENDATION_ORIGIN, import.meta.env.VITE_STAGING_RECOMMENDATION_ORIGIN);
}
