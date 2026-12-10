import { describe, expect, it } from "vitest";
import { clampCrop, placement, sourceSquare, START, zoomAt } from "./photo-crop";

describe("picture cropper", () => {
  it("at the start shows the middle square of a wide picture", () => {
    const wide = sourceSquare(4000, 3000, START);
    expect([wide.sx, wide.sy, wide.side].map((n) => Math.round(n) + 0)).toEqual([500, 0, 3000]);
    const tall = sourceSquare(3000, 4000, START);
    expect([tall.sx, tall.sy, tall.side].map((n) => Math.round(n) + 0)).toEqual([0, 500, 3000]);
  });

  it("never lets the picture leave a gap in the frame", () => {
    // A wide picture can only move sideways at zoom 1.
    expect(clampCrop(4000, 3000, { x: 5, y: 5, z: 1 })).toEqual({ x: (4 / 3 - 1) / 2, y: 0, z: 1 });
    const left = sourceSquare(4000, 3000, clampCrop(4000, 3000, { x: 5, y: 0, z: 1 }));
    expect(left.sx).toBeCloseTo(0);
    const right = sourceSquare(4000, 3000, clampCrop(4000, 3000, { x: -5, y: 0, z: 1 }));
    expect(right.sx + right.side).toBeCloseTo(4000);
  });

  it("keeps the zoom between 1 and 4", () => {
    expect(clampCrop(100, 100, { x: 0, y: 0, z: 0.2 }).z).toBe(1);
    expect(clampCrop(100, 100, { x: 0, y: 0, z: 9 }).z).toBe(4);
  });

  it("zooms around the point under the fingers", () => {
    const c = zoomAt(1000, 1000, START, 2, 0.25, 0.25);
    // The picture point under (0.25, 0.25) stays put.
    const before = placement(1000, 1000, START);
    const after = placement(1000, 1000, c);
    const u0 = (0.75 - before.left) / before.width;
    const u1 = (0.75 - after.left) / after.width;
    expect(u1).toBeCloseTo(u0);
    expect(sourceSquare(1000, 1000, c).side).toBe(500);
  });
});
