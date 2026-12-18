import { describe, expect, it } from "vitest";
import { moveIntentFromKeys } from "./input";

describe("moveIntentFromKeys", () => {
  it("is zero with nothing held", () => {
    expect(moveIntentFromKeys(new Set())).toEqual({ x: 0, z: 0 });
  });

  it("maps WASD and arrows", () => {
    expect(moveIntentFromKeys(new Set(["KeyW"]))).toEqual({ x: 0, z: 1 });
    expect(moveIntentFromKeys(new Set(["ArrowLeft"]))).toEqual({ x: -1, z: 0 });
  });

  it("cancels opposing keys", () => {
    expect(moveIntentFromKeys(new Set(["KeyA", "KeyD"]))).toEqual({ x: 0, z: 0 });
  });

  it("normalises diagonals so they are not faster", () => {
    const { x, z } = moveIntentFromKeys(new Set(["KeyW", "KeyD"]));
    expect(Math.hypot(x, z)).toBeCloseTo(1);
  });
});
