import { describe, expect, it } from "vitest";
import { createDoubleTap, type Flight, type FlightInput, stepFlight } from "./flight";

const still: FlightInput = { move: { x: 0, z: 0 }, climb: 0, isFast: false, yaw: 0, pitch: 0 };
const flat = () => 0;
function flyFor(seconds: number, input: Partial<FlightInput>, floor = flat) {
  let f: Flight = { at: { x: 0, y: 50, z: 0 }, velocity: { x: 0, y: 0, z: 0 } };
  for (let i = 0; i < seconds * 60; i++) f = stepFlight(f, { ...still, ...input }, floor, 1 / 60);
  return f;
}

describe("stepFlight", () => {
  it("hovers when nothing is pressed", () => {
    expect(flyFor(2, {}).at).toEqual({ x: 0, y: 50, z: 0 });
  });
  it("goes where you look", () => {
    const f = flyFor(1, { move: { x: 0, z: 1 }, pitch: -0.5 });
    expect(f.at.z).toBeLessThan(-20);
    expect(f.at.y).toBeGreaterThan(60);
  });
  it("rises and sinks, but never into the ground", () => {
    expect(flyFor(1, { climb: 1 }).at.y).toBeGreaterThan(80);
    expect(flyFor(5, { climb: -1 }).at.y).toBeCloseTo(1.6);
    expect(flyFor(5, { climb: -1 }, () => 30).at.y).toBeCloseTo(31.6);
  });
  it("covers ground much faster with shift", () => {
    const move = { x: 0, z: 1 };
    const slow = flyFor(2, { move }).at.z;
    expect(flyFor(2, { move, isFast: true }).at.z).toBeLessThan(slow * 4);
  });
});

describe("createDoubleTap", () => {
  it("needs two quick taps, and a third does not count again", () => {
    const tap = createDoubleTap(300);
    expect([0, 200, 350, 1000, 1200].map(tap)).toEqual([false, true, false, false, true]);
  });
});
