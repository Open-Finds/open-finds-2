import { useEffect, useRef } from 'react';

/** Draws one moment of the animation. `width` and `height` are the canvas in px. False: finished. */
export type Moment = (ctx: CanvasRenderingContext2D, seconds: number, width: number, height: number) => boolean;

/** A see-through canvas for the painted arrow, as big as its box. Still (and empty) when the phone asks for less motion. */
export function PaintArrow({ moment, className }: { /** Keep it steady (outside the component, or useMemo). */ moment: Moment; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    let width = 0;
    let height = 0;
    const watch = new ResizeObserver(() => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    });
    watch.observe(canvas);
    const start = performance.now();
    // A timer, not requestAnimationFrame: the share pop-up over another app may never get animation frames.
    const timer = setInterval(() => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (width && !moment(ctx, (performance.now() - start) / 1000, width, height)) clearInterval(timer);
    }, 1000 / 60);
    return () => { clearInterval(timer); watch.disconnect(); };
  }, [moment]);
  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none absolute ${className}`} />;
}
