/** A part of a photo, as fractions of its width and height. */
export type Crop = { x: number; y: number; w: number; h: number };
/** The photo behind the frame: its middle, as a fraction of it, and how far in. 1 just fills the frame. */
export type View = { x: number; y: number; zoom: number };
export type Size = { w: number; h: number };
export const ZOOM_MAX = 5;

/** Pixels on screen for each pixel of the photo. */
export const scaleOf = (photo: Size, frame: Size, zoom: number) => Math.max(frame.w / photo.w, frame.h / photo.h) * zoom;
/** The frame is always full: no empty edge can be dragged into it. */
export function inFrame(view: View, photo: Size, frame: Size): View {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, view.zoom)), scale = scaleOf(photo, frame, zoom);
  const hold = (v: number, half: number) => Math.min(1 - half, Math.max(half, v));
  return { zoom, x: hold(view.x, Math.min(.5, frame.w / 2 / (photo.w * scale))), y: hold(view.y, Math.min(.5, frame.h / 2 / (photo.h * scale))) };
}
export function cropOf(view: View, photo: Size, frame: Size): Crop {
  const { x, y, zoom } = inFrame(view, photo, frame), scale = scaleOf(photo, frame, zoom), w = Math.min(1, frame.w / (photo.w * scale)), h = Math.min(1, frame.h / (photo.h * scale));
  return { x: Math.max(0, x - w / 2), y: Math.max(0, y - h / 2), w, h };
}
/** The largest frame of this shape that fits. */
export const frameIn = (room: Size, shape: number): Size => room.w / room.h > shape ? { w: room.h * shape, h: room.h } : { w: room.w, h: room.w / shape };
/** Back to where it was left, when the same photo is cropped again. */
export const viewOf = (crop: Crop, photo: Size, frame: Size): View => inFrame({ x: crop.x + crop.w / 2, y: crop.y + crop.h / 2, zoom: frame.w / (crop.w * photo.w) / scaleOf(photo, frame, 1) }, photo, frame);
