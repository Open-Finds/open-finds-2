/**
 * The only two places a photo of a place comes from: Google's photo server, and our own public bucket of pictures an admin picked
 * (20270116120000). Any other address may lead anywhere, so it is never loaded into the page or passed on.
 */
export const isPlacePhoto = (url: unknown): url is string => typeof url === 'string'
  && /^https:\/\/(lh\d\.googleusercontent\.com|(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co\/storage\/v1\/object\/public\/place-photos)\//.test(url);
