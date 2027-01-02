/** Google's own photos, not ones people added. */
export const fromGoogle = (url?: string | null) => /^https:\/\/lh\d+\.googleusercontent\.com\//.test(url ?? '');

/**
 * Who took a photo, and that the place comes from Google Maps. Google asks for both wherever its places show without its map, in small
 * words beside them; "Google Maps" is never translated, and comes first, so a long name never pushes it off (founder, 28 Dec 2026). No label on the photo (founder, 28 Dec 2026).
 */
export function PhotoCredit({ credit, className = '' }: { credit: { name: string; uri: string | null } | null; className?: string }) {
  return (
    <p className={`line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere] ${className}`.trim()}>
      <span translate="no" className="whitespace-nowrap">Google Maps</span>{credit && <> · Photo: {credit.uri
        ? <a href={credit.uri} target="_blank" rel="noopener noreferrer" draggable={false} className="underline" onClick={(e) => e.stopPropagation()}>{credit.name}</a>
        : credit.name}</>}
    </p>
  );
}
