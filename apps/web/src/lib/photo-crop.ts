// Geometry for the square picture cropper. Everything is in "frame units": the
// square frame is 1 wide, so the maths doesn't care how big it is on screen.
//
// At zoom 1 the picture just covers the frame (its short side fits exactly).
// x / y move the picture's centre away from the frame's centre and are always
// kept small enough that the picture still covers the whole frame.

export interface Crop {
  x: number;
  y: number;
  z: number;
}

export const ZOOM_MAX = 4;
export const START: Crop = { x: 0, y: 0, z: 1 };

const between = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The picture's size in frame units at zoom z. */
function size(w: number, h: number, z: number) {
  const short = Math.min(w, h);
  return { dw: (w / short) * z, dh: (h / short) * z };
}

/** Keeps the zoom in range and the frame covered. */
export function clampCrop(w: number, h: number, c: Crop): Crop {
  const z = between(c.z, 1, ZOOM_MAX);
  const { dw, dh } = size(w, h, z);
  const mx = (dw - 1) / 2;
  const my = (dh - 1) / 2;
  return { z, x: between(c.x, -mx, mx) + 0, y: between(c.y, -my, my) + 0 };
}

/** Zooms to z, keeping the point (fx, fy) (frame units from the centre) where it is. */
export function zoomAt(w: number, h: number, c: Crop, z: number, fx = 0, fy = 0): Crop {
  const next = between(z, 1, ZOOM_MAX);
  const k = next / c.z;
  return clampCrop(w, h, { z: next, x: fx - (fx - c.x) * k, y: fy - (fy - c.y) * k });
}

/** Where the picture sits, as fractions of the frame (for CSS left/top/width/height in %). */
export function placement(w: number, h: number, c: Crop) {
  const { dw, dh } = size(w, h, c.z);
  return { left: 0.5 + c.x - dw / 2, top: 0.5 + c.y - dh / 2, width: dw, height: dh };
}

/** The square of the original picture (in its own pixels) that the frame shows. */
export function sourceSquare(w: number, h: number, c: Crop) {
  const p = placement(w, h, c);
  return { sx: (-p.left / p.width) * w, sy: (-p.top / p.height) * h, side: Math.min(w, h) / c.z };
}
