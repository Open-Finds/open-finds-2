export const stagingSupabase: string;
export const stagingBranch: string;
export const fallbackImage: string;
export function recommendationOrigin(staging: boolean, productionUrl?: string, stagingUrl?: string): string | null;
export function validRecommendationId(id: unknown): id is string;
export function recommendationPath(id: string, staging: boolean): string;
export function publicVenueLink(value: unknown): string | null;
export function cleanVenueName(value: unknown): string;
export function displayAddress(name: unknown, address: unknown): string;
