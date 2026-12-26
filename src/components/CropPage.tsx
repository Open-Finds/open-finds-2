import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Loader2, RotateCcw, ZoomIn } from 'lucide-react';
import { cropOf, frameIn, inFrame, scaleOf, viewOf, ZOOM_MAX, type Size, type View } from '../lib/crop';
import type { Picked } from '../lib/pickedPhotos';
import { FullPage } from './FullPage';

const SHAPES = [{ id: 'own', label: 'Original', ratio: 0 }, { id: 'square', label: 'Square', ratio: 1 }, { id: 'tall', label: 'Tall', ratio: 4 / 5 }, { id: 'wide', label: 'Wide', ratio: 16 / 9 }];
const START: View = { x: .5, y: .5, zoom: 1 };

/** One of my photos before it is sent: drag it, pinch it, choose a shape (founder, 25 Dec 2026). What is in the frame is kept. */
export function CropPage({ photo, onCrop, onBack }: { photo: Picked; onCrop: (crop: Picked['crop']) => Promise<void>; onBack: () => void }) {
  const [url, setUrl] = useState('');
  // The original, not the smaller copy: a small part of it stays sharp.
  useEffect(() => { const made = URL.createObjectURL(photo.file); setUrl(made); return () => URL.revokeObjectURL(made); }, [photo.file]);
  const [size, setSize] = useState<Size | null>(null);
  const [room, setRoom] = useState<Size>({ w: 320, h: 320 });
  const [shape, setShape] = useState(photo.crop?.shape ?? 'own');
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!stage) return;
    const measure = () => { if (stage.clientWidth) setRoom({ w: stage.clientWidth - 32, h: stage.clientHeight - 32 }); };
    measure(); window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [stage]);
  const own = size ? size.w / size.h : 1, frame = frameIn(room, SHAPES.find((s) => s.id === shape)!.ratio || own);
  // Until it is moved, it is where it was left last time.
  const now = !size ? START : inFrame(view ?? (photo.crop && photo.crop.shape === shape ? viewOf(photo.crop, size, frame) : START), size, frame);
  const latest = useRef({ now, size, frame });
  latest.current = { now, size, frame };
  const change = (to: (v: View) => View) => { const { now: v, size: s, frame: f } = latest.current; if (!s || busy) return; const next = inFrame(to(v), s, f); latest.current.now = next; setView(next); };
  const slide = (dx: number, dy: number) => change((v) => { const { size: s, frame: f } = latest.current, k = scaleOf(s!, f, v.zoom); return { ...v, x: v.x - dx / (s!.w * k), y: v.y - dy / (s!.h * k) }; });

  /** One finger moves it, two zoom. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const down = (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture?.(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: PointerEvent) => {
    const all = fingers.current, was = all.get(e.pointerId);
    if (!was) return;
    const to = { x: e.clientX, y: e.clientY }, other = [...all].find(([id]) => id !== e.pointerId)?.[1], apart = (p: typeof to) => Math.hypot(p.x - other!.x, p.y - other!.y);
    if (other) { const grew = apart(to) / Math.max(1, apart(was)); change((v) => ({ ...v, zoom: v.zoom * grew })); slide((to.x - was.x) / 2, (to.y - was.y) / 2); } else slide(to.x - was.x, to.y - was.y);
    all.set(e.pointerId, to);
  };
  const up = (e: PointerEvent) => { fingers.current.delete(e.pointerId); };
  const keys = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: [20, 0], ArrowRight: [-20, 0], ArrowUp: [0, 20], ArrowDown: [0, -20] } as Record<string, [number, number]>)[e.key];
    if (by) { e.preventDefault(); slide(...by); }
  };
  const whole = shape === 'own' && now.zoom === 1;
  const save = async () => {
    setBusy(true); setError('');
    try { await onCrop(whole ? undefined : { ...cropOf(now, size!, frame), shape }); onBack(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const k = size ? scaleOf(size, frame, now.zoom) : 1;
  return <FullPage title="Crop photo" onBack={() => { if (!busy) onBack(); }} footer={<>
    {error && <p role="alert" className="mb-2 text-center text-small text-destructive-text">{error}</p>}
    <button type="button" className="btn-primary btn-lg w-full" disabled={!size || busy} onClick={() => void save()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Cropping…' : 'Use this'}</button></>}>
    <div ref={setStage} role="application" tabIndex={0} aria-label="Your photo. Drag to move it, or use the arrow keys." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}
      className="relative mt-2 h-[46dvh] touch-none select-none overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {url && <img src={url} alt="" draggable={false} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })} onError={() => setError('That photo could not be opened. Try a different one.')}
        className="pointer-events-none absolute left-1/2 top-1/2 max-w-none" style={size ? { width: size.w * k, height: size.h * k, transform: `translate(${-now.x * 100}%, ${-now.y * 100}%)` } : { opacity: 0 }} />}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm outline outline-2 outline-primary [box-shadow:0_0_0_999px_hsl(var(--background)/.72)]" style={{ width: frame.w, height: frame.h }} />
    </div>
    <label className="mt-4 flex min-h-11 items-center gap-3"><ZoomIn size={20} className="shrink-0 text-info" aria-hidden /><span className="sr-only">Zoom</span>
      <input type="range" className="h-11 w-full accent-primary" min={1} max={ZOOM_MAX} step={.01} value={now.zoom} disabled={!size || busy} onChange={(e) => change((v) => ({ ...v, zoom: +e.target.value }))} /></label>
    <div role="group" aria-label="Shape" className="mt-2 grid grid-cols-4 gap-2">{SHAPES.map((s) => <button key={s.id} type="button" aria-pressed={shape === s.id} disabled={busy} onClick={() => { setShape(s.id); setView(START); }}
      className={`min-h-11 rounded-full border px-1 text-small font-semibold ${shape === s.id ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text' : 'border-border bg-card'}`}>{s.label}</button>)}</div>
    {!whole && <button type="button" className="btn-ghost mt-3 w-full" disabled={busy} onClick={() => { setShape('own'); setView(START); }}><RotateCcw size={17} aria-hidden />Back to the whole photo</button>}
  </FullPage>;
}
