import { describe, expect, it } from "vitest";
import { jump, standing, stepBody } from "./stance";
import { enterWater, FLOAT, isUnder, stepSwim, type Waters } from "./swimming";

const lake: Waters = { level: 10, bed: 4, current: [0, 0] };
const DT = 1 / 60;
const swimFor = (seconds: number, climb: number, from = enterWater(standing(8.6), lake)) => {
  let b = from;
  for (let t = 0; t < seconds; t += DT) b = stepSwim(b, lake, climb, DT);
  return b;
};

describe("swimming", () => {
  it("starts only where it's too deep to stand", () => {
    expect(enterWater(standing(9), { ...lake, bed: 9 }).stance).toBe("stand");
    expect(enterWater(standing(8.6), lake).stance).toBe("swim");
    // On a jetty over deep water she's still dry.
    expect(enterWater(standing(10.65), lake).stance).toBe("stand");
  });
  it("floats at the surface and stays there", () => {
    const b = swimFor(5, 0);
    expect(b.y).toBeCloseTo(10 - FLOAT, 2);
    expect(swimFor(3, 1, b).y).toBeCloseTo(10 - FLOAT, 2);
  });
  it("dives to the bed and no further, then floats up again", () => {
    const down = swimFor(9, -1);
    expect(down.y).toBe(4);
    expect(isUnder(down, 10)).toBe(true);
    expect(swimFor(25, 0, down).y).toBeCloseTo(10 - FLOAT, 1);
  });
  it("brings her up when she runs out of breath", () => {
    let b = enterWater(standing(8.6), lake);
    const seen = { lowest: 1, surfaced: false };
    for (let t = 0; t < 40; t += DT) {
      b = stepSwim(b, lake, -1, DT);
      seen.lowest = Math.min(seen.lowest, b.breath);
      if (t > 30 && !isUnder(b, 10)) seen.surfaced = true;
    }
    expect(seen).toEqual({ lowest: 0, surfaced: true });
  });
  it("carries a jump from above under, then back up", () => {
    let b = jump(standing(13));
    for (let t = 0; t < 4 && b.stance !== "swim"; t += DT) b = enterWater(stepBody(b, 4, DT), lake);
    expect(b.stance).toBe("swim");
    const deepest = Math.min(...[0.2, 0.4, 0.6, 0.9, 1.2].map((s) => swimFor(s, 0, b).y));
    expect(deepest).toBeLessThan(10 - FLOAT - 0.5);
    expect(swimFor(14, 0, b).y).toBeCloseTo(10 - FLOAT, 1);
  });
  it("drops her over a waterfall when the water falls away", () => {
    const b = stepSwim(swimFor(2, 0), { level: 2, bed: -4, current: [0, 0] }, 0, DT);
    expect(b.isAloft).toBe(true);
    expect(b.y).toBeCloseTo(10 - FLOAT, 1);
  });
  it("puts her back on her feet in the shallows", () => {
    const b = stepSwim(swimFor(1, 0), { ...lake, bed: 9.2 }, 0, DT);
    expect(b.stance).toBe("stand");
    expect(b.y).toBe(9.2);
  });
});
