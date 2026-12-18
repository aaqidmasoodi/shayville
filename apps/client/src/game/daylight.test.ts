import { describe, expect, it } from "vitest";
import { daylightAt, nextPrayer, prayerAt } from "./daylight";

describe("daylightAt", () => {
  it("runs the sun from east to west by way of the south", () => {
    expect(daylightAt(7).sunDir[0]).toBeGreaterThan(0.8);
    expect(daylightAt(12).sunDir[2]).toBeGreaterThan(0.3);
    expect(daylightAt(17).sunDir[0]).toBeLessThan(-0.8);
  });
  it("puts Fajr before sunrise and Maghrib just after sunset", () => {
    expect(daylightAt(4.9).sunDir[1]).toBeLessThan(-0.15);
    expect(daylightAt(18.35).sunDir[1]).toBeLessThan(0);
    expect(daylightAt(18.35).sunDir[1]).toBeGreaterThan(-0.1);
  });
  it("never jumps from one minute to the next", () => {
    let before = daylightAt(-1 / 60);
    for (let m = 0; m <= 24 * 60; m++) {
      const now = daylightAt(m / 60);
      expect(Math.abs(now.lightIntensity - before.lightIntensity)).toBeLessThan(0.12);
      expect(Math.abs(now.skyLevel - before.skyLevel)).toBeLessThan(0.02);
      expect(Math.abs(now.haze - before.haze)).toBeLessThan(0.03);
      // The one light may only change from sun to moon while it is out.
      const turned = now.lightDir.reduce((s, v, i) => s + v * (before.lightDir[i] ?? 0), 0);
      if (turned < 0.99) expect(now.lightIntensity + before.lightIntensity).toBeLessThan(0.01);
      before = now;
    }
  });
});

describe("prayers", () => {
  it("follow each other round the day", () => {
    const names = [];
    for (let h = 0, i = 0; i < 6; i++) {
      const p = nextPrayer(h);
      names.push(p.name);
      h = p.hour;
    }
    expect(names).toEqual(["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha", "Fajr"]);
  });
  it("leave the morning free, and Isha lasts through the night", () => {
    expect(prayerAt(9)).toBeUndefined();
    expect(prayerAt(2)?.name).toBe("Isha");
    expect(prayerAt(16)?.name).toBe("Asr");
  });
});
