import { describe, expect, it } from "vitest";
import { moodAt } from "./mood";

describe("moodAt", () => {
  it("has no visible pop when the sun hands over to the moon", () => {
    expect(moodAt(0.4999).lightIntensity).toBeCloseTo(0, 2);
    expect(moodAt(0.5).lightIntensity).toBeCloseTo(0, 2);
    expect(moodAt(0.4999).horizon[0]).toBeCloseTo(moodAt(0.5).horizon[0], 2);
  });
  it("is warm by day, cool by night, and clamps", () => {
    const day = moodAt(-1);
    const night = moodAt(2);
    expect(day.light[0]).toBeGreaterThan(day.light[2]);
    expect(night.light[2]).toBeGreaterThan(night.light[0]);
    expect(night.lamps).toBe(1);
  });
});
