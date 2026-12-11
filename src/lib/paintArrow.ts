/**
 * The founder's painted arrow (11 Dec 2026), traced from the drawing with a slimmer line. It is drawn bent along a route with a wave
 * running down it, so it wiggles as it goes (components/PaintArrow).
 */

/** The outline: x, y, x, y… in thousandths of the arrow's length. x runs from the tail to the tip; y is 0 on the middle line. */
const OUTLINE = [
  0, 66, 4, 75, 9, 79, 23, 83, 29, 82, 46, 74, 63, 67, 65, 63, 70, 63, 87, 53, 94, 53, 115, 44,
  137, 35, 158, 26, 178, 19, 199, 12, 220, 5, 240, -2, 263, -8, 286, -14, 308, -20, 331, -26, 354, -32, 375, -36,
  396, -40, 417, -45, 438, -49, 459, -53, 478, -52, 480, -49, 480, -44, 468, -34, 457, -25, 438, -14, 420, -3, 401, 8,
  384, 21, 368, 34, 354, 53, 350, 69, 353, 77, 366, 84, 386, 83, 402, 80, 419, 77, 440, 71, 460, 65, 481, 60,
  501, 54, 522, 48, 525, 51, 525, 56, 514, 62, 502, 69, 516, 67, 535, 61, 554, 55, 574, 48, 593, 42, 612, 36,
  631, 30, 634, 26, 642, 27, 652, 21, 671, 17, 690, 13, 709, 9, 728, 5, 751, 3, 774, 1, 798, 0, 821, -2,
  844, -4, 862, -3, 880, -2, 898, -2, 916, -1, 915, 2, 894, 10, 873, 17, 853, 28, 833, 39, 822, 48, 811, 57,
  806, 69, 822, 60, 839, 52, 856, 44, 872, 35, 892, 28, 913, 21, 933, 14, 951, 10, 970, 7, 988, 3, 997, -2,
  999, -7, 985, -15, 965, -20, 945, -24, 925, -29, 905, -34, 886, -40, 867, -47, 856, -53, 844, -59, 831, -61, 829, -65,
  825, -65, 819, -63, 820, -60, 826, -59, 840, -47, 856, -40, 873, -32, 888, -28, 903, -23, 904, -20, 885, -22, 866, -23,
  846, -24, 827, -26, 804, -26, 780, -26, 764, -25, 748, -23, 732, -22, 709, -18, 686, -14, 662, -10, 639, -6, 616, -2,
  610, 2, 605, 0, 591, 6, 579, 6, 558, 11, 536, 16, 515, 22, 493, 27, 472, 32, 460, 38, 447, 43, 432, 44,
  418, 46, 416, 37, 419, 33, 423, 33, 436, 24, 449, 15, 462, 10, 474, 5, 481, -1, 488, -2, 506, -14, 514, -14,
  530, -22, 547, -31, 557, -39, 571, -58, 561, -73, 543, -81, 526, -83, 509, -85, 495, -84, 481, -84, 474, -81, 461, -81,
  459, -83, 456, -79, 438, -77, 420, -75, 402, -73, 381, -68, 361, -63, 340, -58, 319, -54, 298, -49, 278, -44, 257, -39,
  254, -37, 243, -36, 230, -31, 218, -26, 204, -23, 189, -20, 182, -15, 170, -15, 165, -10, 158, -11, 142, -6, 126, 0,
  110, 5, 104, 4, 101, 1, 102, -4, 115, -12, 115, -14, 97, -7, 79, 0, 63, 4, 46, 14, 30, 23, 18, 34,
  7, 46,
];
/** The drawing's own colours from tail to tip. */
const COLOURS = [
  'rgb(254 121 3)', 'rgb(254 120 3)', 'rgb(254 119 3)', 'rgb(254 113 2)', 'rgb(254 104 2)',
  'rgb(254 96 3)', 'rgb(254 86 3)', 'rgb(254 72 2)', 'rgb(254 68 3)', 'rgb(254 64 4)',
  'rgb(254 61 24)', 'rgb(253 52 52)', 'rgb(247 44 76)', 'rgb(233 37 115)', 'rgb(223 32 151)',
  'rgb(216 12 199)', 'rgb(191 22 230)', 'rgb(175 22 250)', 'rgb(167 21 252)', 'rgb(166 17 253)',
];

export const ARROW_PX = 180;
/** The drawing is stretched lengthways, so it stays slim on a border (founder, 12 Dec): its heights use this instead. */
const HEIGHT_PX = 56;
/** The arrowhead is a little taller than that, or it would be too small to see. */
const HEAD_PX = 72;
/** How far the wave moves the tail. The tip moves least. */
const WIGGLE_PX = 5;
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
    const off = up * ((OUTLINE[i + 1] / 1000) * (along > 0.8 ? HEAD_PX : HEIGHT_PX) + wave);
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
