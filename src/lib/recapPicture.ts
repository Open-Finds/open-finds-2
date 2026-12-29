import type { Recap } from './albums';

const W = 1080, H = 1920;
/** Where each print lies: middle x and y, width, height and turn in degrees. The last ones lie on top. */
const PRINTS = [
  [270, 780, 430, 500, -8], [790, 740, 460, 540, 6], [530, 1010, 420, 490, 3],
  [250, 1240, 400, 460, 7], [830, 1170, 430, 510, -7], [560, 1400, 360, 400, -4],
];
/** Fewer photos lie bigger. */
const FEW: Record<number, number[][]> = {
  1: [[540, 1010, 800, 940, -3]],
  2: [[380, 850, 620, 720, -7], [700, 1210, 620, 720, 5]],
  3: [[330, 790, 540, 620, -8], [740, 960, 560, 640, 6], [430, 1290, 520, 560, -3]],
};

/** A photo ready to draw. */
export const fetchPicture = async (url: string) => {
  // Fetched first: a picture drawn straight from another address would lock the canvas.
  const answer = await fetch(url);
  if (!answer.ok) throw new Error('A photo could not be fetched');
  return createImageBitmap(await answer.blob());
};

/** The month as one tall picture to share, in the app's own colours and lettering. */
export async function drawRecap(recap: Recap, urls: string[]): Promise<Blob> {
  const loaded = (await Promise.allSettled(urls.map(fetchPicture))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!loaded.length) throw new Error('The photos could not be fetched');
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => `hsl(${css.getPropertyValue(name).trim()})`;
  const heading = css.getPropertyValue('--look-title').trim() || 'sans-serif', body = getComputedStyle(document.body).fontFamily;
  await Promise.all([document.fonts?.load(`800 120px ${heading}`), document.fonts?.load(`600 40px ${body}`)]).catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d')!;
  const paper = token('--ai-foreground');
  c.fillStyle = token('--ai'); c.fillRect(0, 0, W, H);
  // A sweep of the brand's orange, and a thin blue one, behind the prints.
  const sweep = (colour: string, width: number, y: number) => { c.strokeStyle = colour; c.lineWidth = width; c.lineCap = 'round'; c.beginPath(); c.moveTo(-60, 1420 + y); c.bezierCurveTo(220, 900 + y, 360, 1660 + y, 640, 1100 + y); c.bezierCurveTo(740, 860 + y, 920, 620 + y, 1160, 860 + y); c.stroke(); };
  sweep(token('--primary'), 170, 0); sweep(token('--info'), 26, 150);

  c.fillStyle = paper; c.textBaseline = 'alphabetic';
  // As big as fits: "September 2025" is longer than "May".
  const write = (text: string, y: number) => { let size = 150; do { c.font = `800 ${size}px ${heading}`; size -= 6; } while (c.measureText(text).width > W - 130 && size > 40); c.fillText(text, 62, y); };
  write(recap.month, 230); write('with friends', 385);

  (FEW[loaded.length] ?? PRINTS).slice(0, loaded.length).forEach(([x, y, w, h, turn], i) => {
    const shot = loaded[i], edge = 16, foot = 54, iw = w - edge * 2, ih = h - edge - foot;
    const scale = Math.max(iw / shot.width, ih / shot.height), sw = iw / scale, sh = ih / scale;
    c.save(); c.translate(x, y); c.rotate(turn * Math.PI / 180);
    c.shadowColor = 'rgb(0 0 0 / .35)'; c.shadowBlur = 40; c.shadowOffsetY = 18;
    c.fillStyle = paper; c.fillRect(-w / 2, -h / 2, w, h);
    c.shadowColor = 'transparent';
    c.drawImage(shot, (shot.width - sw) / 2, (shot.height - sh) / 2, sw, sh, -w / 2 + edge, -h / 2 + edge, iw, ih);
    c.restore(); shot.close?.();
  });

  const stats: [number, string][] = [[recap.days, recap.days === 1 ? 'day out' : 'days out'], [recap.places, recap.places === 1 ? 'place' : 'places'], [recap.mates, recap.mates === 1 ? 'friend' : 'friends']];
  stats.filter(([n]) => n > 0).forEach(([n, word], i) => {
    c.fillStyle = paper;
    c.font = `800 120px ${heading}`; c.fillText(String(n), 62 + i * 340, 1755);
    c.font = `600 42px ${body}`; c.fillText(word, 62 + i * 340, 1815);
  });
  c.font = `600 32px ${body}`; c.fillText('theunsaved.app', 62, 1880);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made'))), 'image/jpeg', 0.9));
}
