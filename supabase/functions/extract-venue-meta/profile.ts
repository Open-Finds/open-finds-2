/**
 * What an Instagram profile page says about its venue. The page's summary (og:description) now only counts followers
 * (22 Dec 2026: "200 Followers, 0 Following, 7 Posts - See Instagram photos…"), so the bio is read from the page's own
 * data instead, with the address the venue writes under its posts when the bio has none.
 */

const JSON_STRING = '"(?:[^"\\\\]|\\\\.)*"';
const text = (raw: string): string => {
  try { return String(JSON.parse(raw)).trim(); } catch { return ""; }
};

const STREET = "street|st|road|rd|avenue|ave|lane|ln|drive|dr|place|pl|terrace|tce|parade|pde|crescent|cres|highway|hwy|boulevard|blvd|square|sq|court|ct|close|plaza|arcade";
// An optional shop or unit, a number ("102-104", "1/102"), then one to three capitalised words and a street word. The
// capitals keep ordinary writing ("5 minutes from this place") from reading as a street.
const ADDRESS = new RegExp(
  "(?<![\\p{L}\\p{N}/])((?:(?:[Ss]hop|[Uu]nit|[Ss]uite|[Ll]evel)\\s*\\d+[A-Za-z]?\\s*[,/]\\s*|\\d+[A-Za-z]?\\s*/\\s*)?(\\d+)[A-Za-z]?(?:\\s*[-–]\\s*\\d+[A-Za-z]?)?" +
  `\\s+(\\p{Lu}[\\p{L}'’.-]*(?:\\s+\\p{Lu}[\\p{L}'’.-]*){0,2}?)\\s+(?:${STREET.split("|").map((w) => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}`).join("|")})(?![\\p{L}\\p{N}]))`,
  "gu",
);

type Found = { key: string; address: string };

/** The street addresses written in a text. Two spellings of one address ("102–104 Albion Street") share a key. */
function addresses(value: string): Found[] {
  return value.split("\n").flatMap((line) => [...line.matchAll(ADDRESS)].map((match): Found => {
    const rest = line.slice(match.index! + match[1].length).split(/[#@|•·"“”()]|\p{Extended_Pictographic}|\.\s/u)[0].slice(0, 60);
    return {
      key: `${match[2]} ${match[3].toLowerCase()}`,
      address: (match[1] + rest).replace(/\s+/g, " ").replace(/[\s,.–-]+$/, ""),
    };
  }));
}

/**
 * The venue's own address from its posts: the only street address in them, written under at least two. A creator's or a
 * chain's profile names several places, and a single mention may be somebody else's, so those give nothing.
 */
export function addressFromPosts(captions: string[]): string | null {
  const perPost = captions.map(addresses);
  const all = perPost.flat();
  if (new Set(all.map(({ key }) => key)).size !== 1 || perPost.filter((found) => found.length).length < 2) return null;
  // The fullest spelling: one with a state or postcode first, then the longest.
  const score = ({ address }: Found) => (/\b(?:ACT|NSW|NT|QLD|SA|TAS|VIC|WA)\b|\b\d{4}$/.test(address) ? 1000 : 0) + address.length;
  return all.sort((a, b) => score(b) - score(a))[0].address;
}

/**
 * The profile's title and description in the shape Instagram's own summary used to have ('… on Instagram: "bio"'), which
 * the app already reads. Null when the page carries neither a bio nor an address, so the page's summary is kept.
 */
export function instagramProfile(html: string, handle: string): { title: string; description: string } | null {
  const field = (name: string) => {
    const values = new Set([...html.matchAll(new RegExp(`"${name}":(${JSON_STRING})`, "g"))].map(([, raw]) => text(raw)).filter(Boolean));
    return values.size === 1 ? [...values][0] : ""; // Two different values: another account is on the page too.
  };
  const bio = field("biography").slice(0, 400);
  // Each post's data runs from its caption to the next one's, and names the account that posted it.
  const captions = html.split('"caption":{"text":').slice(1).flatMap((post) => {
    const caption = post.match(new RegExp(`^${JSON_STRING}`))?.[0];
    const owner = post.match(/"user":\{"username":"([A-Za-z0-9._]+)"/)?.[1];
    return caption && owner?.toLowerCase() === handle.toLowerCase() ? [text(caption)] : [];
  });
  const address = addresses(bio).length ? null : addressFromPosts(captions);
  if (!bio && !address) return null;
  const title = `${field("full_name").slice(0, 100) || handle} (@${handle})`;
  return { title, description: `${title} on Instagram: "${[bio, address].filter(Boolean).join("\n")}"` };
}
