import type { DistanceUnit } from './mdSettings';

/** MD's Settings, tracker 36: a straight-line distance, in kilometres and metres or miles and feet. */
export function formatDistance(km: number, units: DistanceUnit): string {
  if (units === 'imperial') {
    const miles = km / 1.609344;
    if (miles < 0.1) return `${Math.max(10, Math.round(miles * 5280 / 10) * 10).toLocaleString('en-AU')} ft`;
    return `${miles < 10 ? miles.toFixed(1) : Math.round(miles).toLocaleString('en-AU')} mi`;
  }
  if (km < 1) return `${Math.max(10, Math.round(km * 1000 / 10) * 10)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString('en-AU')} km`;
}
