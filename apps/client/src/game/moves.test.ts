import { describe, expect, it } from "vitest";
import type { PlayerState } from "./controller";
import { createMoves } from "./moves";

const still: PlayerState = { x: 0, z: 0, vx: 0, vz: 0, heading: 0 };
const DT = 1 / 60;

describe("moves", () => {
  it("gets up when you walk off from sitting", () => {
    const held = new Set<string>();
    const moves = createMoves(held, () => true);
    moves.press("KeyX");
    expect(moves.step(0, DT).pace).toBe(0);
    held.add("KeyW");
    expect(moves.step(0, DT).pace).toBeGreaterThan(0);
    expect(moves.body.stance).toBe("stand");
  });
  it("uses Space to rise from low down, then to jump", () => {
    const moves = createMoves(new Set(), () => true);
    moves.press("KeyZ");
    moves.press("Space");
    expect(moves.body).toMatchObject({ stance: "stand", isAloft: false });
    moves.press("Space");
    expect(moves.body.isAloft).toBe(true);
  });
  it("keeps her on her feet while dragging", () => {
    const moves = createMoves(new Set(), () => true);
    moves.press("KeyZ", true);
    moves.press("Space", true);
    expect(moves.body).toMatchObject({ stance: "stand", isAloft: false });
  });
  it("reports a landing once, and leans less at a run", () => {
    const held = new Set(["KeyE"]);
    const moves = createMoves(held, () => true);
    moves.press("Space");
    for (let i = 0; i < 60; i++) moves.step(0, DT);
    expect(moves.motion(still).impact).toBeGreaterThan(0);
    expect(moves.motion(still).impact).toBe(0);
    expect(moves.motion(still).lean).toBe(1);
    expect(moves.motion({ ...still, vz: 4 }).lean).toBeLessThan(0.5);
  });
});
