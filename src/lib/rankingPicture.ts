import { fetchPicture } from './recapPicture';
import { TIERS, type Ranked } from './ranking';

const W = 1080, EDGE = 60, TILE = 196, GAP = 20, ACROSS = 4;

/** The ranking as one picture to share, as long as it needs to be. A shop without a photo keeps a plain tile. */
export async function drawRanking(title: string, list: Ranked[], shop: (id: string) => { name: string; url: string | null }): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, alpha = 1) => `hsl(${css.getPropertyValue(name).trim()} / ${alpha})`;
  const heading = css.getPropertyValue('--look-title').trim() || 'sans-serif', body = getComputedStyle(document.body).fontFamily;
  await Promise.all([document.fonts?.load(`800 120px ${heading}`), document.fonts?.load(`600 30px ${body}`)]).catch(() => {});
  const pictures = new Map(await Promise.all(list.map(async ({ id }) => { const { url } = shop(id); return [id, url ? await fetchPicture(url).catch(() => null) : null] as const; })));
  const rows = TIERS.map((tier) => ({ tier, shops: list.filter((r) => r.tier === tier) })).filter((r) => r.shops.length);
  const tall = (n: number) => Math.ceil(n / ACROSS) * (TILE + 74) + GAP * 2 - 6;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = 270 + rows.reduce((sum, r) => sum + tall(r.shops.length) + GAP, 0) + 90;
  const c = canvas.getContext('2d')!, paper = token('--ai-foreground');
  c.fillStyle = token('--ai'); c.fillRect(0, 0, W, canvas.height);
  c.fillStyle = paper;
  // As big as fits, then cut short.
  const fit = (text: string, room: number) => { let t = text; while (c.measureText(t).width > room && t.length > 2) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`; return t; };
  let size = 130;
  do { c.font = `800 ${size}px ${heading}`; size -= 6; } while (c.measureText(title).width > W - EDGE * 2 && size > 60);
  c.fillText(fit(title, W - EDGE * 2), EDGE, 190);
  let y = 270;
  for (const { tier, shops } of rows) {
    const h = tall(shops.length);
    c.fillStyle = token('--ai-foreground', .14);
    c.beginPath(); c.roundRect(EDGE - 20, y, W - EDGE * 2 + 40, h, 28); c.fill();
    c.fillStyle = paper; c.textAlign = 'center';
    c.font = `800 84px ${heading}`; c.fillText(tier, EDGE + 32, y + GAP + TILE / 2 + 28);
    shops.forEach((r, i) => {
      const x = EDGE + 92 + (i % ACROSS) * (TILE + GAP), top = y + GAP + Math.floor(i / ACROSS) * (TILE + 74), shot = pictures.get(r.id);
      c.save(); c.beginPath(); c.roundRect(x, top, TILE, TILE, 24); c.clip();
      c.fillStyle = token('--ai-foreground', .3); c.fillRect(x, top, TILE, TILE);
      if (shot) { const s = Math.min(shot.width, shot.height); c.drawImage(shot, (shot.width - s) / 2, (shot.height - s) / 2, s, s, x, top, TILE, TILE); shot.close?.(); }
      c.restore();
      c.fillStyle = paper; c.font = `600 28px ${body}`; c.fillText(fit(shop(r.id).name, TILE + 8), x + TILE / 2, top + TILE + 40);
    });
    c.textAlign = 'left'; y += h + GAP;
  }
  c.font = `600 32px ${body}`; c.fillText('theunsaved.app', EDGE, y + 45);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made'))), 'image/jpeg', 0.9));
}
