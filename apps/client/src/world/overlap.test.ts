import { describe, expect, it } from "vitest";
import type { Box } from "../game/collision";
import { blocks } from "./layout";

/** Two same-facing surfaces closer than this flicker as the camera moves. */
const MIN_GAP = 0.008;

const span = (b: Box, axis: "X" | "Y" | "Z") => [b[`min${axis}`], b[`max${axis}`]] as const;

function flickering(a: Box, b: Box): string[] {
  const axes = ["X", "Y", "Z"] as const;
  const shared = axes.map((axis) => {
    const [a0, a1] = span(a, axis);
    const [b0, b1] = span(b, axis);
    return Math.min(a1, b1) - Math.max(a0, b0);
  });
  const found: string[] = [];
  axes.forEach((axis, i) => {
    const overlapsAcross = shared.every((s, j) => j === i || s > 1e-6);
    if (!overlapsAcross) return;
    for (const side of [0, 1] as const) {
      if (axis === "Y" && side === 0 && a.minY === 0 && b.minY === 0) continue; // Underground.
      if (Math.abs(span(a, axis)[side] - span(b, axis)[side]) < MIN_GAP) {
        found.push(`${side ? "max" : "min"}${axis} at ${span(a, axis)[side]}`);
      }
    }
  });
  return found;
}

describe("block geometry", () => {
  it("has no two surfaces in the same place", () => {
    const problems: string[] = [];
    blocks.forEach((a, i) => {
      for (const b of blocks.slice(i + 1)) {
        for (const f of flickering(a, b)) {
          problems.push(`${f}: ${JSON.stringify(a)} / ${JSON.stringify(b)}`);
        }
      }
    });
    expect(problems).toEqual([]);
  });
});
