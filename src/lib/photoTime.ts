/** Enough of the file to hold what the camera wrote about the photo. */
const HEAD = 256 * 1024;

/** "2026:12:20 19:12:05", written by the camera in its own local time, from a JPEG's first bytes. */
export function cameraTime(bytes: Uint8Array): Date | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (view.getUint16(0) !== 0xffd8) return null;
    for (let at = 2; at + 4 < view.byteLength;) {
      const marker = view.getUint16(at), size = view.getUint16(at + 2);
      if (marker === 0xffda || marker >> 8 !== 0xff) return null;
      // "Exif\0\0", then a TIFF block.
      if (marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966) {
        const tiff = at + 10, little = view.getUint16(tiff) === 0x4949;
        const find = (dir: number, tag: number) => {
          for (let i = 0, n = view.getUint16(dir, little); i < n; i++) if (view.getUint16(dir + 2 + i * 12, little) === tag) return dir + 2 + i * 12;
          return null;
        };
        const first = tiff + view.getUint32(tiff + 4, little);
        const more = find(first, 0x8769);
        // When it was taken, or else when the file was last changed.
        const entry = (more !== null ? find(tiff + view.getUint32(more + 8, little), 0x9003) : null) ?? find(first, 0x0132);
        if (entry === null) return null;
        const text = tiff + view.getUint32(entry + 8, little);
        const found = String.fromCharCode(...bytes.subarray(text, text + 19)).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
        if (!found) return null;
        const [y, mo, d, h, mi, s] = found.slice(1).map(Number);
        const when = new Date(y, mo - 1, d, h, mi, s);
        return y > 1990 && when.getMonth() === mo - 1 ? when : null;
      }
      at += 2 + size;
    }
  } catch { /* cut short, or not what it says it is */ }
  return null;
}

/**
 * When a photo or video was taken, or null when nothing says. The photo sent to the server is a fresh copy without the
 * camera's details, so only the time goes with it, never the place.
 */
export async function takenAt(file: File, now = Date.now()): Promise<string | null> {
  let when: Date | null = null;
  if (file.type === 'image/jpeg') {
    try { when = cameraTime(new Uint8Array(await file.slice(0, HEAD).arrayBuffer())); } catch { /* the file's own date, below */ }
  }
  // Some phones give a chosen file the time it was chosen: that says nothing.
  if (!when && file.lastModified && now - file.lastModified > 60_000) when = new Date(file.lastModified);
  return when && when.getTime() <= now + 86_400_000 ? when.toISOString() : null;
}
