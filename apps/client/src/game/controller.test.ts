import { describe, expect, it } from "vitest";
import { angleDelta, type PlayerState, RUN_SPEED, stepPlayer, WALK_SPEED } from "./controller";

const start: PlayerState = { x: 0, z: 0, vx: 0, vz: 0, heading: 0 };
const simulate = (
  seconds: number,
  isRunning: boolean,
  yaw = 0,
  boxes: Parameters<typeof stepPlayer>[4] = [],
) => {
  let s = start;
  for (let i = 0; i < seconds * 60; i++) {
    s = stepPlayer(s, { x: 0, z: 1 }, isRunning ? RUN_SPEED : WALK_SPEED, yaw, boxes, 1 / 60);
  }
  return s;
};

describe("stepPlayer", () => {
  it("reaches walking and running speed away from the camera", () => {
    expect(simulate(2, false).vz).toBeCloseTo(-WALK_SPEED, 2);
    expect(simulate(2, true).vz).toBeCloseTo(-RUN_SPEED, 2);
  });
  it("is camera-relative and turns to face travel", () => {
    const s = simulate(2, false, Math.PI / 2);
    expect(s.vx).toBeCloseTo(-WALK_SPEED, 2);
    expect(Math.abs(angleDelta(s.heading, -Math.PI / 2))).toBeLessThan(0.01);
  });
  it("keeps facing what it pulls while stepping back", () => {
    let s = start;
    for (let i = 0; i < 120; i++) s = stepPlayer(s, { x: 0, z: 1 }, 1, 0, [], 1 / 60, 0);
    expect(s.vz).toBeCloseTo(-1, 2);
    expect(s.heading).toBeCloseTo(0, 5);
  });
  it("stops dead at a wall", () => {
    const wall = { minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -4, maxZ: -3 };
    const s = simulate(4, true, 0, [wall]);
    expect(s.z).toBeGreaterThan(-3);
    expect(Math.abs(s.vz)).toBeLessThan(0.01);
  });
});

describe("angleDelta", () => {
  it("takes the short way round", () => {
    expect(angleDelta(3, -3)).toBeCloseTo(Math.PI * 2 - 6);
  });
});
