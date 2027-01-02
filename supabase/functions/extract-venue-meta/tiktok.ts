/**
 * What a public TikTok page says about its post. TikTok's caption service (oEmbed) stopped sending captions
 * (24 Dec 2026: three of three posts came back without one), but the page itself still carries the caption in its data.
 * TikTok only: Instagram has its own readers. Used by the server, and by the phone when TikTok refuses the server.
 */

export type TikTokPost = { caption: string; author: string | null; handle: string | null };

/** The creator's handle, the kind of post and its id, from a full TikTok link. Null for a share link, a profile or another site. */
export function tiktokPostLink(url: string | null | undefined): { handle: string; kind: string; id: string } | null {
  try {
    const { protocol, hostname, pathname } = new URL(url ?? "");
    if (protocol !== "https:" || !/^(?:www\.|m\.)?tiktok\.com$/i.test(hostname)) return null;
    const found = pathname.match(/^\/@([A-Za-z0-9._]{1,40})\/(video|photo)\/(\d{1,25})\/?$/);
    return found ? { handle: found[1], kind: found[2], id: found[3] } : null;
  } catch {
    return null;
  }
}

/** Longest caption kept: TikTok allows about 4,000 characters. */
const MAX_CAPTION = 4000;

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * The caption of the post the link names. The page also carries other posts and TikTok's own wording, so only the post with
 * the link's own id counts. Null when the page has none of it (a robot check, a removed post, a new page layout): never throws.
 */
export function tiktokPost(html: string | null | undefined, url: string): TikTokPost | null {
  const id = tiktokPostLink(url)?.id;
  const data = html?.match(/<script\b[^>]*\bid=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!id || !data) return null;
  try {
    const scope = record(record(JSON.parse(data))?.__DEFAULT_SCOPE__);
    for (const part of Object.values(scope ?? {})) {
      const item = record(record(record(part)?.itemInfo)?.itemStruct);
      if (!item || String(item.id) !== id) continue;
      const caption = text(item.desc, MAX_CAPTION);
      if (!caption) return null;
      const author = record(item.author);
      return { caption, author: text(author?.nickname, 100) || null, handle: text(author?.uniqueId, 40) || null };
    }
  } catch { /* Not the data we know: no caption. */ }
  return null;
}
