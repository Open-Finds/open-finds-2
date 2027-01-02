import { ALBUM_VIDEOS_MAX } from './video';

/**
 * What of the photos just chosen fits in an album, and what to say about the rest, before anything is sent: five videos too many used to be
 * refused only after all of them had been uploaded (founder, 30 Dec 2026).
 */
export function splitForAlbum(files: File[], room: number, videos: number): { fits: File[]; problem: string } {
  let left = Math.max(0, videos), tooMany = 0;
  const allowed = files.filter((f) => { if (!f.type.startsWith('video/')) return true; if (left > 0) { left--; return true; } tooMany++; return false; });
  const fits = allowed.slice(0, Math.max(0, room)), over = allowed.length - fits.length;
  const problem = [tooMany && `Each person can add up to ${ALBUM_VIDEOS_MAX} videos to an album, so ${tooMany === 1 ? '1 video is' : `${tooMany} videos are`} left out.`,
    over && (fits.length ? `Only the first ${fits.length} are here. You can add more afterwards.` : 'This album is full.')].filter(Boolean).join(' ');
  return { fits, problem };
}
