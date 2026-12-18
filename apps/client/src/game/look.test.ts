import { describe, expect, it } from "vitest";
import { createMouseFilter, edgePush } from "./look";

describe("looking with the mouse", () => {
  it("ignores the leap back when the browser recentres the cursor", () => {
    const filter = createMouseFilter();
    const seen = [20, 25, -800, 22, 30].map((dx) => filter(dx, 1600));
    expect(seen).toEqual([20, 25, 0, 22, 30]);
  });
  it("lets you change direction and flick quickly", () => {
    const filter = createMouseFilter();
    expect([40, -60, -350, 15].map((dx) => filter(dx, 1600))).toEqual([40, -60, -350, 15]);
  });
  it("keeps turning at either edge of the screen", () => {
    expect([0, 800, 1599].map((x) => edgePush(x, 1600))).toEqual([-1, 0, 1]);
  });
});
