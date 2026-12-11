/**
 * The founder's painted arrow (11 Dec 2026), traced from the drawing. It is drawn bent along a route with a wave
 * running down it, so it wiggles as it goes (components/PaintArrow).
 */

/** The outline: x, y, x, y… in thousandths of the arrow's length. x runs from the tail to the tip; y is 0 on the middle line. */
const OUTLINE = [
  0, 65, 4, 75, 11, 81, 28, 86, 39, 83, 53, 76, 67, 70, 70, 66, 74, 67, 80, 61, 92, 56, 97, 57,
  119, 48, 141, 39, 163, 30, 183, 23, 204, 16, 224, 9, 244, 2, 265, -4, 286, -9, 307, -15, 328, -21, 349, -26,
  370, -32, 393, -36, 416, -40, 440, -45, 463, -49, 478, -49, 479, -45, 468, -36, 457, -28, 438, -17, 420, -7, 401, 4,
  388, 14, 376, 23, 360, 39, 352, 51, 348, 67, 349, 75, 354, 80, 368, 87, 388, 87, 406, 83, 423, 79, 440, 74,
  457, 68, 462, 69, 481, 63, 501, 57, 520, 51, 523, 51, 523, 55, 512, 60, 501, 65, 500, 68, 493, 75, 512, 69,
  517, 70, 536, 64, 556, 58, 576, 52, 595, 45, 614, 39, 634, 33, 638, 29, 648, 28, 655, 23, 674, 19, 692, 14,
  710, 10, 729, 6, 751, 4, 772, 1, 794, -1, 811, -2, 827, -3, 844, -4, 862, -3, 880, -2, 898, -2, 916, -1,
  915, 2, 894, 10, 874, 17, 854, 28, 833, 39, 822, 48, 812, 56, 807, 69, 813, 67, 816, 63, 822, 63, 832, 55,
  836, 55, 854, 45, 872, 35, 892, 28, 913, 20, 933, 13, 951, 10, 970, 6, 988, 3, 997, -2, 999, -7, 993, -13,
  971, -18, 949, -24, 927, -29, 905, -34, 886, -40, 868, -47, 856, -53, 844, -59, 831, -61, 829, -65, 825, -65, 824, -63,
  820, -63, 820, -60, 826, -59, 840, -47, 856, -40, 873, -33, 888, -28, 903, -23, 904, -20, 885, -22, 866, -23, 846, -24,
  827, -26, 804, -26, 780, -26, 761, -24, 742, -22, 723, -21, 704, -19, 682, -16, 660, -12, 639, -8, 617, -5, 611, -2,
  606, -3, 592, 2, 580, 2, 566, 5, 565, 7, 559, 7, 537, 12, 516, 18, 494, 24, 472, 29, 460, 34, 447, 39,
  442, 37, 422, 42, 421, 38, 434, 32, 444, 24, 455, 17, 466, 12, 478, 7, 485, 1, 491, 1, 504, -5, 511, -11,
  515, -10, 532, -20, 550, -29, 562, -38, 571, -53, 575, -54, 575, -61, 571, -65, 571, -69, 563, -76, 553, -79, 552, -81,
  545, -84, 532, -84, 512, -88, 496, -88, 479, -87, 479, -85, 457, -86, 457, -83, 451, -83, 449, -85, 449, -82, 426, -79,
  402, -76, 383, -72, 364, -68, 344, -63, 325, -59, 306, -55, 285, -49, 264, -43, 259, -44, 254, -41, 244, -40, 232, -36,
  219, -31, 212, -31, 190, -25, 183, -19, 171, -19, 166, -15, 161, -16, 144, -10, 126, -5, 109, 1, 108, -3, 121, -9,
  122, -13, 139, -20, 156, -28, 173, -35, 154, -30, 136, -24, 117, -19, 98, -11, 80, -3, 73, -3, 52, 8, 31, 20,
  19, 32, 7, 43, 4, 49,
];
/** The drawing's own colours from tail to tip. */
const COLOURS = [
  'rgb(254 121 3)', 'rgb(254 120 3)', 'rgb(254 119 3)', 'rgb(254 113 2)', 'rgb(254 104 2)',
  'rgb(254 96 3)', 'rgb(254 86 3)', 'rgb(254 72 2)', 'rgb(254 68 3)', 'rgb(254 64 4)',
  'rgb(254 61 24)', 'rgb(253 52 52)', 'rgb(247 44 76)', 'rgb(233 37 115)', 'rgb(223 32 151)',
  'rgb(216 12 199)', 'rgb(191 22 230)', 'rgb(175 22 250)', 'rgb(167 21 252)', 'rgb(166 17 253)',
];

export const ARROW_PX = 125;
/** How far the wave moves the tail. The tip moves least. */
const WIGGLE_PX = 4;
const WAVE_PX = 62;
const WAVES_PER_S = 1.8;
/** Half the height the arrow can reach either side of its route. */
export const ARROW_REACH = 16;

type Spot = { x: number; y: number; /** Which way the route goes here. */ dx: number; dy: number };
export type Route = { length: number; at: (distance: number) => Spot };

/** A route through these points. A loop goes round and round; otherwise it carries on straight past both ends. */
export function routeThrough(points: [number, number][], loop = false): Route {
  const corners = loop ? [...points, points[0]] : points;
  const reached = [0];
  for (let i = 1; i < corners.length; i++) {
    reached.push(reached[i - 1] + Math.hypot(corners[i][0] - corners[i - 1][0], corners[i][1] - corners[i - 1][1]));
  }
  const length = reached[reached.length - 1];
  return {
    length,
    at: (distance) => {
      const s = loop ? ((distance % length) + length) % length : distance;
      let low = 0;
      let high = corners.length - 2;
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (reached[middle] <= s) low = middle; else high = middle - 1;
      }
      const [x1, y1] = corners[low];
      const [x2, y2] = corners[low + 1];
      const step = reached[low + 1] - reached[low] || 1;
      const dx = (x2 - x1) / step;
      const dy = (y2 - y1) / step;
      const on = s - reached[low];
      return { x: x1 + dx * on, y: y1 + dy * on, dx, dy };
    },
  };
}

/** Round the inside edge of a window, clockwise from the top left. */
export function windowRoute(left: number, top: number, width: number, height: number, radius: number): Route {
  const points: [number, number][] = [];
  const corner = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= 12; i++) {
      const angle = from + (Math.PI / 2) * (i / 12);
      points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
    }
  };
  corner(left + radius, top + radius, Math.PI);
  corner(left + width - radius, top + radius, -Math.PI / 2);
  corner(left + width - radius, top + height - radius, 0);
  corner(left + radius, top + height - radius, Math.PI / 2);
  return routeThrough(points, true);
}

/** Draws the arrow with its tip `tip` px along the route, `seconds` into its wiggle. */
export function drawArrow(ctx: CanvasRenderingContext2D, route: Route, tip: number, seconds: number, upsideDown = false) {
  const up = upsideDown ? -1 : 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = COLOURS[0];
  ctx.beginPath();
  for (let i = 0; i < OUTLINE.length; i += 2) {
    const along = OUTLINE[i] / 1000;
    const wave = WIGGLE_PX * (1 - 0.75 * along) * Math.sin(2 * Math.PI * ((along * ARROW_PX) / WAVE_PX + seconds * WAVES_PER_S));
    const off = up * ((OUTLINE[i + 1] / 1000) * ARROW_PX + wave);
    const { x, y, dx, dy } = route.at(tip - ARROW_PX * (1 - along));
    ctx.lineTo(x - dy * off, y + dx * off);
  }
  ctx.closePath();
  ctx.fill();
  // The colours, band by band, only where the arrow has been drawn.
  ctx.globalCompositeOperation = 'source-atop';
  const band = ARROW_PX / COLOURS.length;
  COLOURS.forEach((colour, i) => {
    const start = tip - ARROW_PX + i * band;
    const a = route.at(start);
    const b = route.at(start + band + 0.7);
    const r = ARROW_REACH + 4;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(a.x - a.dy * r, a.y + a.dx * r);
    ctx.lineTo(b.x - b.dy * r, b.y + b.dx * r);
    ctx.lineTo(b.x + b.dy * r, b.y - b.dx * r);
    ctx.lineTo(a.x + a.dy * r, a.y - a.dx * r);
    ctx.fill();
  });
}
