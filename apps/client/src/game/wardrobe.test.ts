import { describe, expect, it } from "vitest";
import { OUTFITS, outfitAfter, outfitNamed } from "./wardrobe";

describe("the wardrobe", () => {
  it("leaves no gap in her body: each part is covered or shown", () => {
    for (const { shows } of OUTFITS) {
      const has = (p: (typeof shows)[number]) => shows.includes(p);
      expect(has("wear_drawers")).toBe(true);
      expect(has("wear_dress") || (has("wear_shift") && has("skin_shoulders"))).toBe(true);
      expect(has("wear_shoes")).not.toBe(has("skin_feet"));
    }
  });
  it("goes through every outfit and round again, and survives a bad name", () => {
    let o = outfitNamed("nonsense");
    for (const _ of OUTFITS) o = outfitAfter(o);
    expect(o).toBe(OUTFITS[0]);
  });
});
