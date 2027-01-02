const STATE = /\s+(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)(\s+\d{4})?$/i;

/**
 * Suburb-ish: the part ending in a state ("G05, Emerald Sq, Burwood NSW 2134" → "Burwood NSW 2134"),
 * or else the address's second-last part.
 */
export function shortPlace(address: string): string {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  const withState = parts.filter((p) => STATE.test(p)).pop();
  if (withState) return withState;
  if (parts.length >= 3) return parts[parts.length - 2];
  return parts[parts.length - 1] ?? address;
}

/** The suburb alone, for the small cards: "Newtown NSW 2042" → "Newtown". */
export function suburbOf(address: string): string {
  const place = shortPlace(address);
  return place.replace(STATE, '') || place;
}
