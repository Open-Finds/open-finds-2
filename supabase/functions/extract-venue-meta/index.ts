import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { json, preflight } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";
import { consumeRateLimit } from "../_shared/ratelimit.ts";
import { stageLog } from "../_shared/stagelog.ts";
import { assertPublicUrl, followRedirects, safeFetch } from "../_shared/urlguard.ts";
import {
  configureStagingProviders, EXTRACT_VENUE_META, isStagingProviderTarget, providerFetch, withStagingProviderControls,
} from "../_shared/stagingProviders.ts";
import { facebookAuthor, facebookCaption } from "./facebook.ts";
import { instagramProfile } from "./profile.ts";
import { tiktokPost } from "./tiktok.ts";

// Staging only: requests pass the access/budget/ledger controls and trim retries.
// Everywhere else this is a pass-through. See _shared/stagingProviders.ts.
configureStagingProviders(EXTRACT_VENUE_META);

const RATE_LIMIT = 60;
const RATE_WINDOW_SECONDS = 60 * 60;

type Platform = "instagram" | "facebook" | "tiktok" | "youtube" | "other";

type ContentType = "profile" | "reel" | "video" | "post" | "website" | "unknown";

type MetaResult = {
  platform: Platform;
  contentType: ContentType;
  url: string;
  ogTitle: string | null;
  ogDescription: string | null;
  ogSiteName: string | null;
  pageTitle: string | null;
  metaDescription: string | null;
  jsonLd: string | null;
  handle: string | null;
  rawText: string | null;
  oembedTitle: string | null;
  oembedAuthor: string | null;
  oembedHtml: string | null;
  fetched: boolean;
  /** The place the creator tagged on a TikTok (often only a suburb or city), when the page carries one. */
  location?: { name: string; address: string; kind: string } | null;
  /** The page's own search keywords: creators often list the venue and its suburb here. */
  keywords?: string | null;
  /** An Instagram carousel's slide pictures (Instagram's own image links), for AI Save's slide reading. */
  slides?: string[];
  /** The accounts that shared an Instagram collab post together, poster first. Absent when one account posted it. */
  accounts?: string[];
};

/** Hosts Instagram serves post pictures from. Nothing else is ever passed on. */
export const SLIDE_HOSTS = [".cdninstagram.com", ".fbcdn.net"];
export const MAX_SLIDES = 10;

/**
 * The slide pictures of an Instagram carousel, from its public embed page: each slide's display_url, in order,
 * once each. Empty for a single picture or video, and for any link not on Instagram's picture hosts.
 */
export function carouselSlides(html: string | null | undefined): string[] {
  if (!html || !html.includes("GraphSidecar")) return [];
  const text = html.replace(/\\u0026/g, "&").replace(/\\/g, "").replace(/&amp;/g, "&");
  const slides: string[] = [];
  const seen = new Set<string>();
  for (const [, raw] of text.matchAll(/"display_url"\s*:\s*"(https:\/\/[^"\s]{1,1500})"/g)) {
    let url: URL;
    try { url = new URL(raw); } catch { continue; }
    if (url.protocol !== "https:" || !SLIDE_HOSTS.some((host) => url.hostname.endsWith(host))) continue;
    // The post's own cover repeats its first slide: the same picture file.
    const file = url.pathname.split("/").pop() ?? url.pathname;
    if (seen.has(file)) continue;
    seen.add(file);
    slides.push(url.href);
    if (slides.length >= MAX_SLIDES) break;
  }
  return slides;
}

/**
 * The accounts named on an Instagram collab post ("eunicexplores and aperitivosyd"), from its public embed page, in
 * the order shown. A venue often shares a creator's post this way while the caption never names it. Empty when one
 * account posted it. Read from the post's header only, never from the caption or the rest of the page.
 */
export function collabAccounts(html: string | null | undefined): string[] {
  const row = html?.match(/<div\b[^>]*class=["']CollabUsernameRow["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
  if (!row) return [];
  const names = [...row.matchAll(/<span\b[^>]*class=["']UsernameText\b[^"']*["'][^>]*>\s*([A-Za-z0-9._]{2,30})\s*<\/span>/gi)]
    .map(([, name]) => name.toLowerCase());
  const accounts = [...new Set(names)].slice(0, 5);
  return accounts.length > 1 ? accounts : [];
}

/**
 * The location tag in a TikTok page: a flat "poi" object with a name, an address
 * and a kind ("City", "Other Places", "Restaurant" ...). Only those three short
 * strings are read, never anything else on the page.
 */
export function tiktokLocation(html: string): { name: string; address: string; kind: string } | null {
  const found = html.match(/"poi":(\{[^{}]{0,800}\})/);
  if (!found) return null;
  try {
    const poi = JSON.parse(found[1]) as Record<string, unknown>;
    const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
    const name = text(poi.name, 120);
    if (!name) return null;
    return { name, address: text(poi.address, 200), kind: text(poi.ttTypeNameTiny, 40) };
  } catch {
    return null;
  }
}

function detectPlatform(url: string): Platform {
  const lower = url.toLowerCase();
  if (lower.includes("instagram.com")) return "instagram";
  if (lower.includes("facebook.com") || lower.includes("fb.com")) return "facebook";
  if (lower.includes("tiktok.com")) return "tiktok";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube";
  return "other";
}

function detectContentType(url: string, platform: Platform): ContentType {
  const lower = url.toLowerCase();
  if (platform === "instagram") {
    if (lower.includes("/reel/") || lower.includes("/reels/")) return "reel";
    if (lower.includes("/p/")) return "post";
    if (lower.includes("/tv/")) return "video";
    return "profile";
  }
  if (platform === "facebook") {
    if (lower.includes("/watch") || lower.includes("/video") || lower.includes("/videos")) return "video";
    if (lower.includes("/reel")) return "reel";
    if (lower.includes("/posts/")) return "post";
    return "profile";
  }
  if (platform === "tiktok") {
    // Photo carousels are posts like videos, and get the same oEmbed lookup.
    if (lower.includes("/video/") || lower.includes("/photo/")) return "video";
    return "profile";
  }
  if (platform === "youtube") return "video";
  return "website";
}

// Extract creator handle from Instagram og:title patterns like:
//   "PMC Cafe on Instagram"
//   "Brazico Brazilian Churrasco on Instagram: \"...\""
// Returns the username/venue name portion, or null.
function extractHandleFromOgTitle(ogTitle: string | null): string | null {
  if (!ogTitle) return null;
  const m = ogTitle.match(/^(.+?)\s+on\s+Instagram\b/i);
  return m ? m[1].trim() : null;
}

function extractHandle(url: string, platform: Platform): string | null {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return null;

    if (platform === "instagram") {
      if (["p", "reel", "reels", "tv", "stories"].includes(parts[0])) return null;
      return parts[0];
    }
    if (platform === "facebook") {
      if (parts[0] === "pages" && parts.length >= 3) return parts[2];
      if (["profile.php", "groups", "events", "watch", "share", "reel", "reels", "permalink.php", "story.php", "photo", "photo.php"].includes(parts[0])) return null;
      return parts[0];
    }
    if (platform === "tiktok") {
      if (parts[0].startsWith("@")) return parts[0].slice(1);
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

function extractMeta(html: string): {
  ogTitle: string | null;
  ogDescription: string | null;
  ogSiteName: string | null;
  pageTitle: string | null;
  metaDescription: string | null;
  jsonLd: string | null;
  rawText: string | null;
  keywords: string | null;
} {
  const getMeta = (property: string): string | null => {
    const re = new RegExp(
      `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
      "i"
    );
    const m = html.match(re);
    if (m) return m[1];
    // Try reversed order: content before property
    const re2 = new RegExp(
      `<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
      "i"
    );
    const m2 = html.match(re2);
    return m2 ? m2[1] : null;
  };

  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const pageTitle = titleMatch ? titleMatch[1].trim() : null;

  const ogTitle = getMeta("og:title");
  const ogDescription = getMeta("og:description");
  const ogSiteName = getMeta("og:site_name");
  const metaDescription = getMeta("description");
  const keywords = getMeta("keywords")?.trim().slice(0, 400) || null;

  // Extract JSON-LD blocks
  const jsonLdMatches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  const jsonLdBlocks: string[] = [];
  for (const m of jsonLdMatches) {
    jsonLdBlocks.push(m[1].trim());
  }
  const jsonLd = jsonLdBlocks.length > 0 ? jsonLdBlocks.join("\n") : null;

  // Extract visible text (strip scripts, styles, tags)
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  // Cap to avoid huge payloads — higher for video/reel content which needs more context
  if (text.length > 6000) text = text.slice(0, 6000);
  const rawText = text || null;

  return { ogTitle, ogDescription, ogSiteName, pageTitle, metaDescription, jsonLd, rawText, keywords };
}

async function fetchWithHeaders(
  url: string,
  mobile: boolean
): Promise<string | null> {
  try {
    const ua = mobile
      ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1"
      : "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    const res = await safeFetch(url, {
      headers: {
        "User-Agent": ua,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-AU,en;q=0.9",
        "Cache-Control": "no-cache",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
      },
    });
    if (!res || !res.ok) return null;
    const html = await res.text();
    return html;
  } catch {
    return null;
  }
}

// Parse caption text and author from Instagram/Facebook oEmbed HTML.
// The embed HTML is a static blockquote — the caption is NOT in it (it's
// loaded by Instagram's embed.js script at runtime). But the embed HTML
// DOES contain the permalink URL, which the AI can use for web search.
function parseMetaOEmbedHtml(
  html: string,
  platform: Platform
): { title: string | null; author: string | null } {
  let title: string | null = null;
  let author: string | null = null;

  // Extract permalink from embed HTML — this is the canonical post URL
  const permalinkMatch = html.match(
    /data-instgrm-permalink=["'](https?:\/\/[^"']+)["']/i
  );
  if (permalinkMatch) {
    const permalink = permalinkMatch[1];
    // For Facebook, the author username is in the permalink path
    if (platform === "facebook") {
      try {
        const parts = new URL(permalink).pathname.split("/").filter(Boolean);
        if (parts.length >= 1) author = parts[0];
      } catch {
        // ignore
      }
    }
    // Use the permalink as the "title" so the AI has a searchable URL
    // when the HTML scrape returned nothing useful
    title = permalink;
  }

  return { title: title || null, author: author || null };
}

// Convert Instagram reel URL to post URL for oEmbed API compatibility
function instagramReelToPostUrl(url: string): string {
  // /reel/CODE/ -> /p/CODE/  (oEmbed only accepts /p/ URLs)
  return url.replace(/\/reel\//i, "/p/").replace(/\/reels\//i, "/p/");
}

async function fetchMetaOEmbed(
  url: string,
  platform: Platform,
  contentType: ContentType
): Promise<{ title: string | null; author: string | null; html: string | null } | null> {
  try {
    let endpoint: string;
    let oembedUrl: string;

    if (platform === "instagram") {
      // Instagram oEmbed only accepts /p/ URLs, not /reel/ URLs
      const postUrl = contentType === "reel" ? instagramReelToPostUrl(url) : url;
      // Only works for posts and reels, not profiles
      if (contentType === "profile") return null;
      endpoint = "instagram_oembed";
      oembedUrl = `https://graph.facebook.com/v21.0/${endpoint}?url=${encodeURIComponent(postUrl)}`;
    } else if (platform === "facebook") {
      // Facebook oEmbed — posts and videos
      if (contentType === "profile") return null;
      if (contentType === "video") {
        endpoint = "oembed_video";
      } else {
        endpoint = "oembed_post";
      }
      oembedUrl = `https://graph.facebook.com/v21.0/${endpoint}?url=${encodeURIComponent(url)}`;
    } else {
      return null;
    }

    const res = await providerFetch(oembedUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.error) return null;

    const embedHtml = typeof data.html === "string" ? data.html : null;
    const parsed = embedHtml ? parseMetaOEmbedHtml(embedHtml, platform) : { title: null, author: null };

    return {
      title: parsed.title,
      author: parsed.author,
      html: embedHtml,
    };
  } catch {
    return null;
  }
}

/**
 * Share links that hide the real page until followed. A TikTok shared from
 * the app is vm.tiktok.com/… or tiktok.com/t/…: no creator, no video id, so
 * read as a "profile" it never reached the oEmbed lookup.
 */
function isShortLink(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "vm.tiktok.com" || host === "vt.tiktok.com") return true;
    if (host === "tiktok.com" && u.pathname.startsWith("/t/")) return true;
    return ["fb.watch", "instagr.am", "bit.ly", "t.co", "tinyurl.com"].includes(host);
  } catch {
    return false;
  }
}

/** The plain video address, without tracking parameters (?lang=, ?_t=, ...). */
function canonicalTikTokUrl(url: string): string {
  try {
    const m = new URL(url).pathname.match(/^\/@([^/]+)\/(video|photo)\/(\d+)/);
    return m ? `https://www.tiktok.com/@${m[1]}/${m[2]}/${m[3]}` : url;
  } catch {
    return url;
  }
}

/**
 * TikTok turns away some requests from cloud servers (about one in three in
 * testing, for any video), sometimes for a few seconds at a time, so a failed
 * lookup is retried over ~6s. The AI step after this takes far longer.
 * Staging retries too: without them about one in three TikTok lookups failed in testing.
 */
async function fetchTikTokOEmbed(
  videoUrl: string,
  captionOnPage: () => Promise<boolean>,
): Promise<{ title: string | null; author: string | null; handle: string | null } | null> {
  const url = canonicalTikTokUrl(videoUrl);
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000 * attempt));
    const result = await fetchTikTokOEmbedOnce(url);
    // An answer without a caption (every post since Dec 2026) is still TikTok's answer: asking again changes nothing.
    if (result || await captionOnPage()) return result;
  }
  return null;
}

async function fetchTikTokOEmbedOnce(
  videoUrl: string
): Promise<{ title: string | null; author: string | null; handle: string | null } | null> {
  try {
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`;
    const res = await providerFetch(oembedUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.message || data.code) return null;
    const title = typeof data.title === "string" ? data.title.trim() : null;
    const author =
      typeof data.author_name === "string" ? data.author_name.trim() : null;
    // author_name is the display name; author_unique_id is the @handle.
    const handle =
      typeof data.author_unique_id === "string" ? data.author_unique_id.trim() : null;
    return { title: title || null, author: author || null, handle: handle || null };
  } catch {
    return null;
  }
}

Deno.serve(withStagingProviderControls("extract-venue-meta", async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;

  if (req.method !== "POST") {
    return json(req, { error: "Method not allowed" }, 405);
  }

  const started = Date.now();
  try {
    // Fetching arbitrary URLs on a caller's behalf is only offered to
    // signed-in users, and is capped per user.
    const auth = await requireUser(req);
    if (!auth.ok) return json(req, { error: auth.error }, auth.status);

    const limit = await consumeRateLimit("extract-venue-meta", auth.user.id, RATE_LIMIT, RATE_WINDOW_SECONDS);
    if (!limit.allowed) {
      stageLog("extract-venue-meta", "extract", started, "rate_limited");
      return json(
        req,
        { error: "Rate limit reached. Try again shortly." },
        429,
        { "Retry-After": String(limit.retryAfter) },
      );
    }

    const { url } = await req.json();
    if (!url || typeof url !== "string") {
      return json(req, { error: "URL is required" }, 400);
    }

    const guard = assertPublicUrl(url);
    if (!guard.ok) {
      stageLog("extract-venue-meta", "extract", started, "url_rejected");
      return json(req, { error: guard.error }, 400);
    }

    // Everything below reads the page a share link points to, not the link.
    const target = isShortLink(url) ? await followRedirects(url) : url;

    const platform = detectPlatform(target);
    const contentType = detectContentType(target, platform);
    const handle = extractHandle(target, platform);

    // A carousel's slide pictures, from the same embed page (no extra request).
    let slides: string[] = [];
    // The accounts of a collab post, from that page too.
    let accounts: string[] = [];

    // The public caption embed often has the caption when the Reel page serves a login shell.
    if (platform === "instagram" && (contentType === "post" || contentType === "reel")) {
      const shortcode = new URL(target).pathname.match(/\/(?:p|reel)\/([A-Za-z0-9_-]+)\/?$/)?.[1];
      if (shortcode) {
        const embed = await fetchWithHeaders("https://www.instagram.com/p/" + shortcode + "/embed/captioned/", false);
        slides = carouselSlides(embed);
        accounts = collabAccounts(embed);
        const captionHtml = embed?.match(/<div\b[^>]*class=["']Caption["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
        const caption = captionHtml ? extractMeta(captionHtml).rawText?.slice(0, 1200) : null;
        if (caption) {
          stageLog("extract-venue-meta", "extract", started, "caption_embed", {
            platform, content: contentType, caption_chars: caption.length, has_handle: !!handle, slides: slides.length, accounts: accounts.length,
          });
          return json(req, { platform, contentType, url: target, handle, ogDescription: caption, fetched: true, ...(slides.length ? { slides } : {}), ...(accounts.length ? { accounts } : {}) });
        }
      }
    }

    // Kick off oEmbed and HTML scrape in parallel for maximum speed
    const oembedPromises: Promise<{ title: string | null; author: string | null; html: string | null } | null>[] = [];

    // Meta oEmbed for Instagram posts/reels and Facebook posts/videos
    if (
      (platform === "instagram" && (contentType === "post" || contentType === "reel")) ||
      (platform === "facebook" && (contentType === "post" || contentType === "video" || contentType === "reel"))
    ) {
      oembedPromises.push(fetchMetaOEmbed(target, platform, contentType));
    } else {
      oembedPromises.push(Promise.resolve(null));
    }

    // HTML scrape — try mobile UA first for Instagram reels, desktop for everything else
    const scrapePromise = (async () => {
      if (platform === "instagram" && contentType === "reel") {
        // On staging each fetch is a counted provider call, so the fallbacks are skipped.
        let h = await fetchWithHeaders(target, true);
        if (!h && !isStagingProviderTarget()) h = await fetchWithHeaders(target, false);
        if (!h && !isStagingProviderTarget()) {
          const variant = target.includes("?") ? target + "&__d=1" : target + "?__d=1";
          h = await fetchWithHeaders(variant, true);
        }
        return h;
      } else {
        return await fetchWithHeaders(target, false);
      }
    })();

    // TikTok's caption: from the page we already read, else from oEmbed (which stopped sending captions in Dec 2026).
    const isTikTokPost = platform === "tiktok" && contentType === "video";
    const tiktokPagePromise = isTikTokPost ? scrapePromise.then((page) => tiktokPost(page, target)) : Promise.resolve(null);
    const tiktokPromise = isTikTokPost
      ? fetchTikTokOEmbed(target, async () => await tiktokPagePromise !== null)
      : Promise.resolve(null);

    const [metaOembed, tiktokOembed, tiktokPage, html] = await Promise.all([
      oembedPromises[0],
      tiktokPromise,
      tiktokPagePromise,
      scrapePromise,
    ]);

    // Merge oEmbed data
    let oembedTitle: string | null = null;
    let oembedAuthor: string | null = null;
    let oembedHtml: string | null = null;

    if (metaOembed) {
      oembedTitle = metaOembed.title;
      oembedAuthor = metaOembed.author;
      oembedHtml = metaOembed.html;
    }
    if (tiktokOembed) {
      oembedTitle = tiktokOembed.title || oembedTitle;
      oembedAuthor = tiktokOembed.author || oembedAuthor;
    }
    if (tiktokPage) {
      oembedTitle = tiktokPage.caption;
      oembedAuthor = oembedAuthor ?? tiktokPage.author;
    }
    // The @handle: from the link itself, else what TikTok says the creator is.
    const creatorHandle = handle || tiktokOembed?.handle || null;

    // If HTML scrape failed, return whatever we have from oEmbed
    if (!html) {
      const result: MetaResult = {
        platform,
        contentType,
        url: target,
        ogTitle: null,
        ogDescription: null,
        ogSiteName: null,
        pageTitle: null,
        metaDescription: null,
        jsonLd: null,
        handle: creatorHandle,
        rawText: null,
        oembedTitle,
        oembedAuthor,
        oembedHtml,
        fetched: oembedTitle !== null || oembedAuthor !== null || slides.length > 0,
        ...(slides.length ? { slides } : {}),
      };
      stageLog("extract-venue-meta", "extract", started, result.fetched ? "oembed_only" : "nothing_fetched", {
        platform, content: contentType, caption_chars: oembedTitle?.length ?? 0, has_handle: !!creatorHandle,
        tiktok_oembed: tiktokOembed !== null, meta_oembed: metaOembed !== null, html: false,
      });
      return json(req, result);
    }

    const meta = extractMeta(html);
    // An Instagram profile's summary no longer carries its bio: read it from the page's data (see profile.ts).
    const profile = platform === "instagram" && contentType === "profile" && handle ? instagramProfile(html, handle) : null;
    if (profile) {
      meta.ogTitle = profile.title;
      meta.ogDescription = profile.description;
      meta.metaDescription = null;
    }

    // Facebook's summary is cut short: the whole caption is further down the same page (see facebook.ts).
    const facebookText = platform === "facebook" ? facebookCaption(html, meta.ogDescription ?? meta.metaDescription) : null;
    if (facebookText) {
      meta.ogTitle = facebookAuthor(meta.ogTitle) ?? meta.ogTitle;
      meta.ogDescription = facebookText;
      meta.metaDescription = null;
    }

    // Prefer oEmbed title/author if HTML scrape returned generic data
    // (e.g. Instagram returns just "Instagram" as page title).
    // But don't override with a permalink URL — that's not a real title.
    const isGenericTitle =
      !meta.ogTitle ||
      meta.ogTitle === "Instagram" ||
      meta.ogTitle === "Facebook" ||
      meta.ogTitle === "TikTok" ||
      meta.ogTitle === "TikTok - Make Your Day" ||
      meta.ogTitle === "YouTube";

    const oembedIsUrl = oembedTitle ? /^https?:\/\//.test(oembedTitle) : false;

    const finalOgTitle =
      isGenericTitle && oembedTitle && !oembedIsUrl ? oembedTitle : meta.ogTitle;
    const finalOgDescription =
      (!meta.ogDescription || meta.ogDescription === meta.ogTitle) && oembedTitle && !oembedIsUrl
        ? oembedTitle
        : meta.ogDescription;

    // For Instagram reels/posts, the URL-based handle is null (the path is /reel/CODE/).
    // Try to recover the creator name from og:title ("Venue Name on Instagram").
    const ogTitleHandle =
      platform === "instagram" && !handle
        ? extractHandleFromOgTitle(meta.ogTitle)
        : null;

    const result: MetaResult = {
      platform,
      contentType,
      url: target,
      ogTitle: finalOgTitle,
      ogDescription: finalOgDescription,
      ogSiteName: meta.ogSiteName,
      pageTitle: meta.pageTitle,
      metaDescription: meta.metaDescription,
      jsonLd: meta.jsonLd,
      handle: creatorHandle || oembedAuthor || ogTitleHandle,
      rawText: meta.rawText,
      oembedTitle,
      oembedAuthor,
      oembedHtml,
      fetched: true,
      location: platform === "tiktok" ? tiktokLocation(html) : null,
      keywords: meta.keywords,
      ...(slides.length ? { slides } : {}),
      ...(accounts.length ? { accounts } : {}),
    };

    stageLog("extract-venue-meta", "extract", started, finalOgDescription ? "ok" : "no_caption", {
      platform, content: contentType, caption_chars: finalOgDescription?.length ?? 0, has_handle: !!result.handle,
      tiktok_oembed: tiktokOembed !== null, meta_oembed: metaOembed !== null, html: true,
      tiktok_page: tiktokPage !== null, facebook_full: facebookText !== null,
    });
    return json(req, result);
  } catch (err) {
    stageLog("extract-venue-meta", "extract", started, "internal_error");
    console.error("[extract-venue-meta] internal error", String(err));
    return json(req, { error: "Internal error" }, 500);
  }
}));
