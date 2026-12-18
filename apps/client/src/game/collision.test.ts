import { describe, expect, it } from "vitest";
import { type Box, raycastBoxes, resolveCircle } from "./collision";

const box: Box = { minX: -1, maxX: 1, minY: 0, maxY: 3, minZ: -1, maxZ: 1 };

describe("resolveCircle", () => {
  it("leaves a clear circle alone", () => {
    expect(resolveCircle({ x: 3, z: 0 }, 0.5, [box])).toEqual({ x: 3, z: 0 });
  });
  it("pushes out of a face and keeps the sliding axis", () => {
    const p = resolveCircle({ x: 1.2, z: 0.4 }, 0.5, [box]);
    expect(p.x).toBeCloseTo(1.5);
    expect(p.z).toBeCloseTo(0.4);
  });
  it("escapes when the centre is inside", () => {
    expect(resolveCircle({ x: 0.9, z: 0 }, 0.5, [box]).x).toBeCloseTo(1.5);
  });
});

describe("raycastBoxes", () => {
  it("hits the near face", () => {
    expect(raycastBoxes([5, 1, 0], [-1, 0, 0], 10, [box])).toBeCloseTo(4);
  });
  it("returns the max distance on a miss", () => {
    expect(raycastBoxes([5, 4, 0], [-1, 0, 0], 10, [box])).toBe(10);
    expect(raycastBoxes([5, 1, 0], [1, 0, 0], 10, [box])).toBe(10);
  });
});
