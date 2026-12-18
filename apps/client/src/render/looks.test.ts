import { describe, expect, it } from "vitest";
import type { Rgb } from "../game/mood";
import { LOOKS, lookNamed } from "./looks";

const luma = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

describe("looks", () => {
  it.each(LOOKS.map((l) => [l.id, l] as const))("%s never turns light into dark", (_, look) => {
    for (const grade of [look.day, look.night]) {
      let last = -1;
      for (let v = 0; v <= 1.0001; v += 0.05) {
        const out = grade([v, v, v]);
        expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...out)).toBeLessThanOrEqual(1);
        expect(luma(out)).toBeGreaterThanOrEqual(last);
        last = luma(out);
      }
    }
  });
  it("calms strong colours but keeps lamps orange at night", () => {
    for (const look of LOOKS.slice(1)) {
      const [r, g, b] = look.day([0.2, 0.75, 0.25]);
      expect(g - Math.min(r, b)).toBeLessThan(0.5);
      const lamp = look.night([0.9, 0.5, 0.2]);
      expect(lamp[0]).toBeGreaterThan(lamp[2] + 0.2);
    }
  });
  it("falls back to the theme", () => {
    expect(lookNamed("nonsense").id).toBe("epic");
    expect(lookNamed(null).id).toBe("epic");
    expect(lookNamed("Silver").id).toBe("silver");
  });
});
