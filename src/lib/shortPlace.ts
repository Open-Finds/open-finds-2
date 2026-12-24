/** Suburb-ish: the address's second-last part ("12 King St, Newtown NSW 2042, Australia" → "Newtown NSW 2042"). */
export function shortPlace(address: string): string {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 2];
  return parts[parts.length - 1] ?? address;
}

/** The suburb alone, for the small cards: "Newtown NSW 2042" → "Newtown". */
export function suburbOf(address: string): string {
  const place = shortPlace(address);
  return place.replace(/\s+(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)(\s+\d{4})?$/i, '') || place;
}
