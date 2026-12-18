import { describe, expect, it } from "vitest";
import { easeWeather, type Weather, weatherAt } from "./weather";

const days = Array.from({ length: 2000 }, (_, i) => 48 + i / 4);

describe("weather", () => {
  it("rains on fields, snows on peaks and blows dust over dunes, never mixed up", () => {
    const most = (land: "meadow" | "peaks" | "goldenDunes", key: keyof Weather) =>
      Math.max(...days.map((h) => weatherAt(3, h, land, "natural")[key]));
    expect([most("meadow", "rain"), most("meadow", "snow"), most("meadow", "dust")]).toEqual([
      1, 0, 0,
    ]);
    expect([most("peaks", "snow"), most("peaks", "rain")]).toEqual([1, 0]);
    expect([most("goldenDunes", "dust"), most("goldenDunes", "rain")]).toEqual([1, 0]);
  });

  it("is fair most of the time", () => {
    const wet = days.filter((h) => weatherAt(3, h, "meadow", "natural").storm > 0.2).length;
    expect(wet / days.length).toBeGreaterThan(0.03);
    expect(wet / days.length).toBeLessThan(0.35);
  });

  it("keeps desert heat to the middle of the day", () => {
    expect(weatherAt(3, 3, "saltFlat", "natural").heat).toBe(0);
    expect(weatherAt(3, 13, "saltFlat", "heat").heat).toBe(1);
  });

  it("clouds over before it rains, and the ground dries after", () => {
    let now = weatherAt(1, 0, "meadow", "clear");
    const rain = weatherAt(1, 0, "meadow", "rain");
    now = easeWeather(now, rain, 1);
    expect(now.storm).toBeGreaterThan(0);
    expect(now.rain).toBe(0);
    for (let i = 0; i < 60; i++) now = easeWeather(now, rain, 1);
    expect(now).toEqual(rain);
    const clear = weatherAt(1, 0, "meadow", "clear");
    for (let i = 0; i < 10; i++) now = easeWeather(now, clear, 1);
    expect(now.rain).toBeLessThan(0.1);
    expect(now.wet).toBeGreaterThan(0.5);
  });
});
