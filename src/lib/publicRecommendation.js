const defaultOrigin = 'https://theunsaved.app';
export const stagingSupabase = 'https://crpkzysdtnoomzimibhe.supabase.co';
export const stagingBranch = 'feature/ai-save-quick-share';
export const fallbackImage = '/icon-512.png';

export function recommendationOrigin(staging, productionUrl, stagingUrl) {
  const value = staging ? stagingUrl : productionUrl || defaultOrigin;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      url.pathname !== '/' || url.search || url.hash) return null;
    if (staging && (!url.hostname.includes('.') || /^(?:\d+\.){3}\d+$|\.(?:localhost|local|internal)$/i.test(url.hostname))) return null;
    if (staging && [productionUrl, defaultOrigin, 'https://www.theunsaved.app', 'https://open-finds-2.vercel.app']
      .some(origin => origin?.replace(/\/$/, '') === url.origin)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function validRecommendationId(id) {
  return typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
}

export function recommendationPath(id, staging) {
  return (staging ? '/venue/' : '/v/') + id;
}

export function publicVenueLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The venue's name as a friend should read it: AI Save sometimes leaves separators on the end
 * ("Yee3 • World Square •"), which look like a mistake in a card title.
 */
export function cleanVenueName(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s•·|,;:–—-]+/u, '')
    .replace(/[\s•·|,;:–—-]+$/u, '');
}

/** The address without the venue's name repeated at the front ("Katsu Haki, Shop 4a/505 George St"). */
export function displayAddress(name, address) {
  const text = String(address ?? '').trim();
  const lead = cleanVenueName(name).toLowerCase() + ',';
  return lead.length > 1 && text.toLowerCase().startsWith(lead) ? text.slice(lead.length).trim() || text : text;
}
