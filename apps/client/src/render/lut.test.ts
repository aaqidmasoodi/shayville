import { describe, expect, it } from "vitest";
import { bakeLut, gradeDay, gradeNight } from "./lut";

describe("grades", () => {
  it("day warms neutrals, night cools them", () => {
    const day = gradeDay([0.6, 0.6, 0.6]);
    const night = gradeNight([0.3, 0.3, 0.3]);
    expect(day[0]).toBeGreaterThan(day[2]);
    expect(night[2]).toBeGreaterThan(night[0]);
  });
  it("night leaves lamplight orange", () => {
    const [r, , b] = gradeNight([0.9, 0.5, 0.2]);
    expect(r - b).toBeGreaterThan(0.6);
  });
});

describe("bakeLut", () => {
  it("lays voxels out red-fastest", () => {
    const lut = bakeLut((c) => c, 2);
    expect([...lut.slice(4, 8)]).toEqual([255, 0, 0, 255]);
    expect([...lut.slice(16, 20)]).toEqual([0, 0, 255, 255]);
  });
});
