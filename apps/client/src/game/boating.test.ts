import { describe, expect, it } from "vitest";
import { type Boat, craftOf, isTipped, type Strokes, stepBoat, type Water } from "./boating";

const DT = 1 / 60;
const still: Water = { level: 2, current: [0, 0] };
const moored: Boat = { x: 0, y: 2, z: 0, vx: 0, vy: 0, vz: 0, turn: 0, spin: 0 };
const REST: Strokes = { ahead: 0, turn: 0, isHurrying: false };
function row(
  kind: "skiff" | "quffa",
  seconds: number,
  strokes: Partial<Strokes>,
  water: Water | ((b: Boat) => Water) = still,
  isFree: (x: number, z: number) => boolean = () => true,
  from = moored,
) {
  const craft = craftOf(kind);
  if (!craft) throw new Error("no such boat");
  let b = from;
  for (let t = 0; t < seconds; t += DT)
    b = stepBoat(
      b,
      craft,
      { ...REST, ...strokes },
      (t / 1.6) % 1,
      typeof water === "function" ? water(b) : water,
      isFree,
      DT,
    );
  return b;
}
const speed = (b: Boat) => Math.hypot(b.vx, b.vz);

describe("boats", () => {
  it("make good way when paddled, the long boat quicker than the round one", () => {
    const long = speed(row("skiff", 15, { ahead: 1 }));
    const round = speed(row("quffa", 15, { ahead: 1 }));
    expect(long).toBeGreaterThan(1.4);
    expect(long).toBeLessThan(2.6);
    expect(round).toBeGreaterThan(0.7);
    expect(round).toBeLessThan(long);
    expect(speed(row("skiff", 15, { ahead: 1, isHurrying: true }))).toBeGreaterThan(long * 1.3);
  });
  it("hold their course, turn when asked, and glide to a stop", () => {
    expect(Math.abs(row("skiff", 10, { ahead: 1 }).turn)).toBeLessThan(0.25);
    expect(row("skiff", 4, { turn: 1 }).turn).toBeGreaterThan(1);
    const under = row("skiff", 8, { ahead: 1 });
    expect(speed(row("skiff", 1, {}, still, undefined, under))).toBeGreaterThan(0.5);
    expect(speed(row("skiff", 12, {}, still, undefined, under))).toBeLessThan(0.01);
  });
  it("are carried off by the current", () => {
    const b = row("quffa", 10, {}, { level: 2, current: [0.6, 0] });
    expect(b.vx).toBeCloseTo(0.6, 1);
    expect(b.x).toBeGreaterThan(4);
  });
  it("stop at the bank and can slide along it", () => {
    const b = row("skiff", 12, { ahead: 1 }, { level: 2, current: [0.5, 0] }, (_, z) => z < 5);
    expect(b.z).toBeLessThanOrEqual(5);
    expect(b.z).toBeGreaterThan(4);
    expect(b.x).toBeGreaterThan(3);
  });
  it("ride the surface, and tip over at a waterfall", () => {
    const rapids = (b: Boat) => ({ level: 2 - b.z * 0.15, current: [0, 1] as const });
    const ride = row("skiff", 6, {}, rapids);
    expect(Math.abs(ride.y - (2 - ride.z * 0.15))).toBeLessThan(0.15);
    expect(isTipped(ride, 2 - ride.z * 0.15)).toBe(false);
    const over = row("skiff", 0.3, {}, { level: -8, current: [0, 1] });
    expect(isTipped(over, -8)).toBe(true);
  });
});
