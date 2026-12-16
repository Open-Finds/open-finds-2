/** Lines and dots that run along an edge: the phone menu's arc (MainNavigation). */

const DOT_TRAIL_PX = 40;

type Spot = { x: number; y: number; /** Which way the route goes here. */ dx: number; dy: number };
export type Route = { length: number; at: (distance: number) => Spot };

/** A route through these points. It carries on straight past both ends. */
export function routeThrough(points: [number, number][]): Route {
  const reached = [0];
  for (let i = 1; i < points.length; i++) {
    reached.push(reached[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const length = reached[reached.length - 1];
  return {
    length,
    at: (s) => {
      let low = 0;
      let high = points.length - 2;
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (reached[middle] <= s) low = middle; else high = middle - 1;
      }
      const [x1, y1] = points[low];
      const [x2, y2] = points[low + 1];
      const step = reached[low + 1] - reached[low] || 1;
      const dx = (x2 - x1) / step;
      const dy = (y2 - y1) / step;
      const on = s - reached[low];
      return { x: x1 + dx * on, y: y1 + dy * on, dx, dy };
    },
  };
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
