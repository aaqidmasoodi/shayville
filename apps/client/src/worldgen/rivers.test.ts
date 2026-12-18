import { describe, expect, it } from "vitest";
import { isWater } from "./land";
import { seedFromText } from "./noise";
import { createTerrain } from "./terrain";

describe("rivers", () => {
  const worlds = ["Baghdad", "Basra", "Kufa"].map((n) => createTerrain(seedFromText(n)));
  const REACH = 8;

  it("run without a break from their springs to the sea or a lake", () => {
    for (const { rivers, home, at } of worlds) {
      const ci = Math.round(home.x / rivers.CELL);
      const cj = Math.round(home.z / rivers.CELL);
      let uphill = 0;
      let points = 0;
      for (let i = ci - REACH; i <= ci + REACH; i++)
        for (let j = cj - REACH; j <= cj + REACH; j++) {
          const a = rivers.node(i, j);
          if (a.height < 0 || rivers.flow(a) < 4) continue;
          const b = rivers.down(a);
          let last = Number.POSITIVE_INFINITY;
          for (let k = 0; b && k <= 30; k++) {
            const gx = a.x + ((b.x - a.x) * k) / 30;
            const gz = a.z + ((b.z - a.z) * k) / 30;
            // Undo the bends to find where this point of the river really lies.
            let x = gx;
            let z = gz;
            for (let n = 0; n < 12; n++) {
              const [bx, bz] = rivers.bend(x, z);
              x += gx - bx;
              z += gz - bz;
            }
            const g = at(x - home.x, z - home.z);
            if (!isWater(g.land) || g.height >= g.waterLevel)
              expect.fail(`dry at ${x - home.x}, ${z - home.z}: ${g.land}`);
            points++;
            if (g.waterLevel > last + 0.4) uphill++;
            last = g.waterLevel;
          }
          // Follow it all the way down.
          let end = a;
          for (let n = rivers.down(end); n; n = rivers.down(end)) {
            expect(n.height).toBeLessThan(end.height);
            end = n;
          }
          expect(end.height < 0 || at(...mouth(end)).land === "lake").toBe(true);
          function mouth(n: { x: number; z: number }): [number, number] {
            let { x, z } = n;
            for (let k = 0; k < 12; k++) {
              const [bx, bz] = rivers.bend(x, z);
              x += n.x - bx;
              z += n.z - bz;
            }
            return [x - home.x, z - home.z];
          }
        }
      expect(points).toBeGreaterThan(500);
      expect(uphill / points).toBeLessThan(0.002);
    }
  });
});
