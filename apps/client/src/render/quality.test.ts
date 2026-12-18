import { describe, expect, it } from "vitest";
import { createQualityGovernor } from "./quality";

function feed(frame: (i: number) => number, frames = 120) {
  const governor = createQualityGovernor();
  for (let i = 0; i < frames; i++) governor.sample(frame(i));
  return governor.scale;
}

describe("quality governor", () => {
  it("keeps full resolution on steady 60 Hz and 50 Hz screens", () => {
    expect(feed(() => 16.7, 600)).toBe(1);
    expect(feed(() => 20, 600)).toBe(1);
  });

  it("drops resolution when every fifth frame misses a refresh", () => {
    expect(feed((i) => (i % 5 === 0 ? 33.4 : 16.7))).toBeLessThan(1);
  });

  it("drops resolution when every frame is slow", () => {
    expect(feed(() => 33.4)).toBeLessThan(1);
  });

  it("ignores a few stray hitches", () => {
    expect(feed((i) => (i % 30 === 0 ? 60 : 16.7))).toBe(1);
  });

  it("forgives a single slow spell", () => {
    expect(feed((i) => (i < 60 ? 40 : 16.7), 600)).toBe(1);
  });

  it("ignores long stalls such as a tab switch", () => {
    expect(feed((i) => (i % 3 === 0 ? 2000 : 16.7), 600)).toBe(1);
  });

  it("stops at the lowest resolution", () => {
    expect(feed(() => 100, 6000)).toBe(0.6);
  });
});
