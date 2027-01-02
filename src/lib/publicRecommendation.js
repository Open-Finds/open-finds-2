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

/**
 * A public Instagram or TikTok post's plain address, or null for anything else. The same rule as the database's for
 * Quick Share links (publish_standalone_venue_recommendation), so only letters, digits and _ . / @ - are ever kept.
 */
export function publicPostLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  const link = value.trim().split(/[?#]/)[0].replace(/\/+$/, '');
  return /^https:\/\/((www\.)?instagram\.com\/(reels?|p|tv)\/[A-Za-z0-9_-]+|(www\.)?tiktok\.com\/@[A-Za-z0-9_.-]+\/video\/[0-9]+|(vm|vt)\.tiktok\.com\/[A-Za-z0-9]+)$/.test(link) ? link : null;
}

/**
 * The path of a venue's page. `post` is the post the person sharing it found it on: the shared page itself belongs to
 * everyone, so the post travels in the link ("Originally spotted on Instagram"), never who shared it.
 */
export function placePath(id, post) {
  const link = publicPostLink(post);
  return '/place/' + id + (link ? '?post=' + link.slice('https://'.length) : '');
}

/** A short link's code: no 0, 1, i, l or o, which are easily misread. The same rule as the database's (place_links). */
const PLACE_CODE = /^[a-hjkmnp-z2-9]{5,8}$/;

/**
 * The path of a short venue link: /p/myung-jang-korean-bbq-x7k2m (founder, 30 Dec 2026). The words are only for people to read,
 * four at most; the code at the end finds the place, and the post it was shared from.
 */
export function shortPlacePath(name, code) {
  const words = String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').replace(/['’]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean).slice(0, 4).join('-').slice(0, 40).replace(/-+$/, '');
  return '/p/' + (words ? words + '-' : '') + code;
}

/** The code in a short link, or null when it can't be one. */
export function placeCode(value) {
  const code = typeof value === 'string' && value.length <= 80 ? value.toLowerCase().split('-').pop() : '';
  return PLACE_CODE.test(code) ? code : null;
}

/** The post in a venue page's link (`?post=`), checked again because anyone can type a link. */
export function postFromParam(value) {
  return typeof value === 'string' ? publicPostLink('https://' + value) : null;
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
