import { describe, expect, it } from "vitest";
import type { Thing } from "../worldgen/pieces";
import { draftOf, isSettled, launched, stepDrift } from "./floating";
import type { Waters } from "./swimming";

const jar: Thing = { kind: "jar", x: 0, y: 5, z: 0, turn: 0, scale: 1 };
const river = (x: number): Waters => ({ level: 5, bed: x > 6 ? 4.9 : 2, current: [1, 0] });
const run = (t: Thing, seconds: number) => {
  let d = launched(t);
  for (let s = 0; s < seconds; s += 1 / 60)
    d = stepDrift(d, draftOf(t), river(d.x), [0, 0], 1 / 60);
  return d;
};

describe("things in water", () => {
  it("floats an empty jar downstream, sitting low", () => {
    const d = run(jar, 8);
    expect(d.y).toBeCloseTo(4.6, 1);
    expect(d.x).toBeGreaterThan(1);
    expect(isSettled(d)).toBe(false);
  });
  it("sinks a full one to the bed, where it stays", () => {
    const d = run({ ...jar, full: true }, 8);
    expect(d.y).toBe(2);
    expect(isSettled(d)).toBe(true);
  });
  it("runs aground in the shallows", () => {
    const d = run(jar, 40);
    expect(d.x).toBeLessThan(8);
    expect(d.y).toBeCloseTo(4.9, 1);
    expect(isSettled(d)).toBe(true);
  });
});
