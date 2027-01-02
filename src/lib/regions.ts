import type { Coord } from './geolocation';

/**
 * Areas people name that are far wider than a suburb (founder, 30 Dec 2026: "hike blue mountain" found nothing). A suburb's 3 km round the
 * middle of the Blue Mountains is bush with no name in it. Known here, so finding one costs nothing. `km`: how far round it to look.
 */
export type Region = { name: string; also?: string[]; coord: Coord; km: number };
export const REGIONS: Region[] = [
  { name: 'Blue Mountains', also: ['Blue Mountain', 'Blue Mtns'], coord: { lat: -33.7, lon: 150.36 }, km: 35 },
  { name: 'Hunter Valley', coord: { lat: -32.78, lon: 151.3 }, km: 30 },
  { name: 'Central Coast', coord: { lat: -33.38, lon: 151.4 }, km: 30 },
  { name: 'Northern Beaches', coord: { lat: -33.7, lon: 151.29 }, km: 15 },
  { name: 'Eastern Suburbs', coord: { lat: -33.9, lon: 151.26 }, km: 7 },
  { name: 'Inner West', coord: { lat: -33.89, lon: 151.15 }, km: 7 },
  { name: 'North Shore', coord: { lat: -33.79, lon: 151.18 }, km: 10 },
  { name: 'Western Sydney', also: ['West Sydney'], coord: { lat: -33.81, lon: 150.94 }, km: 20 },
  { name: 'Sutherland Shire', also: ['The Shire'], coord: { lat: -34.05, lon: 151.12 }, km: 12 },
  { name: 'Royal National Park', coord: { lat: -34.12, lon: 151.06 }, km: 14 },
  { name: 'Ku-ring-gai Chase', also: ['Kuringgai', 'Ku ring gai'], coord: { lat: -33.63, lon: 151.21 }, km: 14 },
  { name: 'Southern Highlands', coord: { lat: -34.5, lon: 150.42 }, km: 30 },
  { name: 'South Coast', coord: { lat: -35.1, lon: 150.6 }, km: 60 },
  { name: 'Wollongong', coord: { lat: -34.425, lon: 150.893 }, km: 15 },
  { name: 'Newcastle', coord: { lat: -32.927, lon: 151.776 }, km: 15 },
  { name: 'Kangaroo Valley', coord: { lat: -34.737, lon: 150.536 }, km: 15 },
  { name: 'Jervis Bay', coord: { lat: -35.05, lon: 150.69 }, km: 15 },
];
/** Every way each is typed, for reading a sentence. */
export const REGION_NAMES = REGIONS.flatMap((r) => [r.name, ...(r.also ?? [])]);
const key = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
export const regionOf = (typed: string): Region | undefined => REGIONS.find((r) => [r.name, ...(r.also ?? [])].some((n) => key(n) === key(typed)));
