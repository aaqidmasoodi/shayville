import { describe, expect, it } from "vitest";
import type { Thing } from "../worldgen/pieces";
import { climbPose, startClimb, stepClimb, treeAhead, trunkAt } from "./climbing";

const palm: Thing = { kind: "datePalm", x: 10, y: 3, z: 5, turn: 0.7, scale: 1.1 };
const DT = 1 / 60;
const climbFor = (seconds: number, up: number, around = 0) => {
  let c = startClimb(palm, { x: 10, y: 3, z: 6 });
  for (let t = 0; t < seconds; t += DT) c = stepClimb(c, up, around, DT);
  return c;
};

describe("climbing", () => {
  it("finds the tree in front of her, and none behind or out of reach", () => {
    const me = { x: 10, z: 6, heading: Math.PI };
    expect(treeAhead(me, [palm])).toBe(palm);
    expect(treeAhead({ ...me, heading: 0 }, [palm])).toBeUndefined();
    expect(treeAhead({ ...me, z: 8 }, [palm])).toBeUndefined();
    expect(treeAhead(me, [{ ...palm, kind: "boulder" }])).toBeUndefined();
  });
  it("goes up at a steady pace and stops below the crown", () => {
    expect(climbPose(climbFor(2, 1)).y).toBeCloseTo(3 + 0.12 + 1.6, 1);
    expect(climbFor(60, 1).height).toBeCloseTo(5.2 * 1.1);
  });
  it("stays against the bark, facing it, all the way up and round", () => {
    for (const [seconds, around] of [
      [1, 0],
      [3, 1],
      [5, -1],
    ] as const) {
      const c = climbFor(seconds, 1, around);
      const p = climbPose(c);
      const t = trunkAt(palm, c.height + 0.9);
      const d = Math.hypot(p.x - t.x, p.z - t.z);
      expect(d).toBeCloseTo(t.radius + 0.22);
      expect(p.x + Math.sin(p.heading) * d).toBeCloseTo(t.x);
      expect(p.z + Math.cos(p.heading) * d).toBeCloseTo(t.z);
    }
  });
  it("comes down to the ground", () => {
    expect(climbFor(3, -1).height).toBeLessThan(0);
  });
});
