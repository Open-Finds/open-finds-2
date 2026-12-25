import { Capacitor } from '@capacitor/core';
import { nativeShare } from './nativeShare';

const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** A picture to the phone's share menu, or saved as a file where there is none. */
export async function sharePicture(picture: Blob, name: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const fileName = `${name.replace(/[^\w\- ]+/g, '').trim() || 'photo'}.jpg`;
  if (Capacitor.getPlatform() === 'android') { await nativeShare.sharePicture({ data: await base64(picture), name: fileName }); return 'shared'; }
  const file = new File([picture], fileName, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; /* refused: save it instead */ }
  }
  const url = URL.createObjectURL(file), link = document.createElement('a');
  link.href = url; link.download = fileName;
  document.body.append(link); link.click(); link.remove();
  // Give the download a moment, or Safari can lose it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}

/** One album photo, fetched and shared. */
export async function sharePhoto(url: string, name: string) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error('The photo could not be fetched');
  return sharePicture(await answer.blob(), name);
}
