import { describe, expect, it } from "vitest";
import { createFixedStepper } from "./loop";

describe("createFixedStepper", () => {
  it("emits whole steps and carries the remainder", () => {
    const s = createFixedStepper(0.1);
    expect(s.advance(0.25)).toBe(2);
    expect(s.alpha).toBeCloseTo(0.5);
    expect(s.advance(0.05)).toBe(1);
    expect(s.alpha).toBeCloseTo(0);
  });

  it("caps steps after a long stall and drops the backlog", () => {
    const s = createFixedStepper(0.1, 3);
    expect(s.advance(10)).toBe(3);
    expect(s.alpha).toBe(0);
  });

  it("ignores negative time", () => {
    const s = createFixedStepper(0.1);
    expect(s.advance(-1)).toBe(0);
  });
});
