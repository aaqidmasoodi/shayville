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
    for (let i = 0; i < 120; i++)
      s = stepPlayer(s, { x: 0, z: 1 }, 1, 0, [], 1 / 60, { turn: 2, facing: 0 });
    expect(s.vz).toBeCloseTo(-1, 2);
    expect(s.heading).toBeCloseTo(0, 5);
  });
  it("turns about with weight: no snap, and no sliding sideways on the way", () => {
    let s = { ...simulate(2, false), heading: Math.PI };
    let widest = 0;
    let frames = 0;
    let turned = 0;
    while (Math.abs(angleDelta(s.heading, 0)) > 0.1 && frames < 300) {
      const next = stepPlayer(s, { x: 0, z: -1 }, WALK_SPEED, 0, [], 1 / 60);
      widest = Math.max(widest, Math.abs(angleDelta(s.heading, next.heading)) * 60);
      turned += angleDelta(s.heading, next.heading);
      s = next;
      frames++;
      const speed = Math.hypot(s.vx, s.vz);
      const sideways = s.vx * Math.cos(s.heading) - s.vz * Math.sin(s.heading);
      if (frames > 25 && speed > 0.3) expect(Math.abs(sideways) / speed).toBeLessThan(0.45);
    }
    expect(widest).toBeLessThanOrEqual(4.001);
    expect(Math.abs(turned)).toBeGreaterThan(3);
    expect(frames / 60).toBeGreaterThan(0.7);
    expect(frames / 60).toBeLessThan(1.5);
  });
  it("backs away when lying down instead of turning right round", () => {
    let s = { ...start, heading: Math.PI };
    for (let i = 0; i < 120; i++)
      s = stepPlayer(s, { x: 0, z: -1 }, 0.45, 0, [], 1 / 60, { turn: 1.15, backsUp: true });
    expect(angleDelta(s.heading, Math.PI)).toBeCloseTo(0, 5);
    expect(s.vz).toBeGreaterThan(0.3);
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
