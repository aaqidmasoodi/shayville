import { describe, expect, it } from "vitest";
import { hasRoom, obstacle, pushOut, raycastObstacles, topUnder } from "./obstacles";

const wall = obstacle(10, 0, Math.PI / 4, [3, 0.5], 0, 4);

describe("turned obstacles", () => {
  it("pushes a player out along the wall's own face", () => {
    const p = pushOut({ x: 10.05, z: 0.05 }, 0, 0.3, [wall]);
    expect(Math.hypot(p.x - 10, p.z)).toBeCloseTo(0.8);
    expect(p.x - 10).toBeCloseTo(p.z);
  });
  it("lets you step over low things and walk under high ones", () => {
    const p = { x: 10, z: 0 };
    expect(pushOut(p, 3.8, 0.3, [wall])).toEqual(p);
    expect(pushOut(p, -3, 0.3, [wall])).toEqual(p);
  });
  it("gives low tops to stand on, but only once you are up there", () => {
    const p = { x: 10, z: 0 };
    expect(topUnder(p, 0, [wall])).toBeUndefined();
    expect(topUnder(p, 3.9, [wall])).toBe(4);
    expect(topUnder({ x: 14, z: 0 }, 3.9, [wall])).toBeUndefined();
  });
  it("knows who fits under a beam", () => {
    const beam = obstacle(0, 0, 0, [2, 2], 1, 2);
    expect(hasRoom({ x: 0, z: 0 }, 0, 1.75, 0.3, [beam])).toBe(false);
    expect(hasRoom({ x: 0, z: 0 }, 0, 0.6, 0.3, [beam])).toBe(true);
  });
  it("stops a ray at the turned face", () => {
    const s = Math.SQRT1_2;
    const hit = raycastObstacles(
      { x: 10 - 5 * s, y: 1, z: -5 * s },
      { x: s, y: 0, z: s },
      9,
      [wall],
      0,
    );
    expect(hit).toBeCloseTo(4.5);
  });
});
