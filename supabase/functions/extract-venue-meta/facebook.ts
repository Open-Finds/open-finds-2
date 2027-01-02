/**
 * The whole caption of a public Facebook post. The page's own summary (og:description) stops after about 200 characters, which
 * cut off a reel's list of ten places (29 Dec 2026), while the same page carries the full text in its data. It reads only the
 * page already opened for the link somebody shared: nothing more is requested, and nobody is signed in.
 */

/** Longest caption kept: far more than AI Save sends on, far less than Facebook allows. */
const MAX_CAPTION = 5000;
/** A shorter summary than this could be the start of any post on the page. */
const MIN_MATCH = 12;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** The page writes emoji and accents as codes ("&#x1f33f;"). */
function decode(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,4}));/gi, (entity, hex?: string, number?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? entity;
    const point = hex ? Number.parseInt(hex, 16) : Number(number);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

const plain = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * The full caption, or null to keep the summary. The page also carries other posts, so only a text that starts exactly as this
 * post's summary does counts. Never throws.
 */
export function facebookCaption(html: string | null | undefined, summary: string | null | undefined): string | null {
  if (!html || !summary) return null;
  const start = plain(plain(decode(summary)).replace(/(?:\.{3}|…)$/, ""));
  if (start.length < MIN_MATCH) return null;
  for (const [, raw] of html.matchAll(/"message":\{"text":("(?:[^"\\]|\\.)*")/g)) {
    try {
      const text = String(JSON.parse(raw)).trim();
      if (plain(text).startsWith(start)) return Array.from(text).slice(0, MAX_CAPTION).join("");
    } catch { /* Not a text we can read: try the next. */ }
  }
  return null;
}

/** Who posted it: a reel's title is "10K views · 127 reactions | the caption | Vietnam Express Sapa". */
export function facebookAuthor(title: string | null | undefined): string | null {
  const parts = decode(title ?? "").split(" | ");
  return parts.length > 1 ? parts[parts.length - 1].trim().slice(0, 100) || null : null;
}
