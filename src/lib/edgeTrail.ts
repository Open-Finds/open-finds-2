/** Lines and dots that run along an edge: a window's border (ProgressBorder) or the phone menu's arc (MainNavigation). */

const DOT_TRAIL_PX = 40;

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

/** A line along the route from `tail` to `head` px, fading towards its tail unless `fade` is false. */
export function drawTrail(ctx: CanvasRenderingContext2D, route: Route, tail: number, head: number, width: number, fade = true) {
  const pieces = Math.max(1, Math.ceil((head - tail) / 1.5));
  const alpha = ctx.globalAlpha;
  ctx.lineWidth = width;
  ctx.lineCap = fade ? 'butt' : 'round';
  for (let i = 0; i < pieces; i++) {
    const a = route.at(tail + ((head - tail) * i) / pieces);
    const b = route.at(tail + ((head - tail) * (i + 1)) / pieces);
    if (fade) ctx.globalAlpha = alpha * ((i + 1) / pieces);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
}

/** The purple square dot with its small trail, `head` px along the route. As wide as the line it runs on. */
export function drawDot(ctx: CanvasRenderingContext2D, route: Route, head: number, colour: string, width: number) {
  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;
  drawTrail(ctx, route, head - DOT_TRAIL_PX, head, width);
  const reach = width / 2;
  const { x, y, dx, dy } = route.at(head);
  // Turned to face along the route.
  const corner = (along: number, across: number) => ctx.lineTo(x + reach * (dx * along - dy * across), y + reach * (dy * along + dx * across));
  ctx.beginPath();
  corner(1, 1); corner(1, -1); corner(-1, -1); corner(-1, 1);
  ctx.fill();
}
