import { describe, expect, it } from "vitest";
import { resolveCircle } from "../game/collision";
import { PLAYER_RADIUS } from "../game/controller";
import { SPAWN, walkColliders } from "./layout";

/** Flood fill on a half-metre grid from the spawn point, using real collision. */
function reachable(): Set<string> {
  const free = (x: number, z: number) => {
    const p = resolveCircle({ x, z }, PLAYER_RADIUS, walkColliders);
    return Math.hypot(p.x - x, p.z - z) < 1e-6;
  };
  const cell = (v: number) => Math.round(v * 2);
  const queue: [number, number][] = [[cell(SPAWN.x), cell(SPAWN.z)]];
  const seen = new Set<string>([queue[0]?.join() ?? ""]);
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [cx, cz] = next;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const n: [number, number] = [cx + dx, cz + dz];
      const key = n.join();
      if (seen.has(key) || seen.size > 20_000) continue;
      if (!free((cx + dx / 2) / 2, (cz + dz / 2) / 2) || !free(n[0] / 2, n[1] / 2)) continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return seen;
}

describe("courtyard layout", () => {
  const seen = reachable();
  it("lets you walk to every area", () => {
    const places = { court: [4, 4], arcade: [-16, 0], alley: [-5, 29], shatranjHouse: [20, 0] };
    for (const [name, [x = 0, z = 0]] of Object.entries(places)) {
      expect(seen.has(`${x * 2},${z * 2}`), name).toBe(true);
    }
  });
  it("has no way out of the world", () => {
    for (const key of seen) {
      const [x = 0, z = 0] = key.split(",").map((v) => Number(v) / 2);
      expect(x > -18 && x < 27 && z > -14.5 && z < 31, key).toBe(true);
    }
  });
});
