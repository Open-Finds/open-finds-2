export const VIDEO_SECONDS = 30;
/** Videos each person can put in one album. The database keeps to the same number (20270124120000). */
export const ALBUM_VIDEOS_MAX = 10;
const MAX_BYTES = 50 * 1024 * 1024;

/** A short video for a memory, without the place it was filmed. Throws what to tell the person. */
export async function readyVideo(file: File): Promise<Blob> {
  if (!/^video\/(mp4|quicktime|webm)/.test(file.type)) throw new Error('That video could not be opened. Try a different one.');
  if (await seconds(file) > VIDEO_SECONDS + 1) throw new Error(`Videos can be up to ${VIDEO_SECONDS} seconds. Trim it first, then add it.`);
  if (file.size > MAX_BYTES) throw new Error('That video is too big. Try a shorter one.');
  return withoutPlace(file);
}

function seconds(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  return new Promise<number>((resolve, reject) => {
    const cannot = () => reject(new Error('That video could not be opened. Try a different one.'));
    const timer = setTimeout(cannot, 15_000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      if (video.duration !== Infinity) { resolve(video.duration); return; }
      // Some recordings only know their length once they have been read to the end.
      video.ondurationchange = () => { if (video.duration !== Infinity) resolve(video.duration); };
      video.currentTime = 1e7;
      setTimeout(cannot, 5_000);
    };
    video.onerror = () => { clearTimeout(timer); cannot(); };
    video.src = url;
  }).finally(() => { video.removeAttribute('src'); URL.revokeObjectURL(url); });
}

/** Coordinates as phones write them: +33.8688+151.2093/, with or without a height. */
const PLACE = /[+-]\d{2}\.\d{2,}[+-]\d{3}\.\d{2,}(?:[+-]\d+(?:\.\d+)?)?/g;

/**
 * Phones write where a video was filmed into its description, which anyone who can watch it could read. The numbers
 * become zeros, so every part keeps its size and the video itself is never touched. MP4 and MOV only: WebM has no place.
 */
export async function withoutPlace(file: Blob): Promise<Blob> {
  if (file.type.startsWith('video/webm')) return file;
  const parts: BlobPart[] = [];
  for (let at = 0; at < file.size;) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    if (head.byteLength < 8) { parts.push(file.slice(at)); break; }
    const name = String.fromCharCode(...[4, 5, 6, 7].map((i) => head.getUint8(i)));
    let size = head.getUint32(0);
    if (size === 1 && head.byteLength === 16) size = Number(head.getBigUint64(8));
    const end = size < 8 ? file.size : Math.min(file.size, at + size);
    const part = file.slice(at, end);
    if (name === 'mdat') parts.push(part);
    else {
      const bytes = new Uint8Array(await part.arrayBuffer());
      const text = new TextDecoder('latin1').decode(bytes);
      for (const found of text.matchAll(PLACE)) {
        for (let i = found.index!; i < found.index! + found[0].length; i++) if (bytes[i] >= 48 && bytes[i] <= 57) bytes[i] = 48;
      }
      // The other way of writing it is not text: the whole entry becomes empty space.
      for (let i = text.indexOf('loci'); i >= 4; i = text.indexOf('loci', i + 4)) {
        const length = new DataView(bytes.buffer).getUint32(i - 4);
        if (length < 12 || length > 1024 || i - 4 + length > bytes.length) continue;
        bytes.set([102, 114, 101, 101], i);
        bytes.fill(0, i + 4, i - 4 + length);
      }
      parts.push(bytes);
    }
    at = end;
  }
  return new Blob(parts, { type: file.type });
}
