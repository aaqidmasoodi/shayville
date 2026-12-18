import { type Ground, isWater, type Land } from "./land";
import { hash, noise, ramp, random } from "./noise";
import { type PieceName, shapeOf, type Thing } from "./pieces";
import { CITY_RADIUS, createPlanner, gap, type Place, type Road } from "./places";
import { isNatural, layOut, type SiteTools } from "./sites";
import { COMPASS, createTerrain } from "./terrain";

/**
 * The finished world: land, then the ground levelled for each place, then roads, then
 * everything that stands on it. The ground is a lattice of points 2 m apart joined by
 * triangles; drawing, walking and building all read that same lattice, so feet and
 * foundations always meet the ground you see.
 */
export const LATTICE = 2;
const PLACE_CELL = 1024;
const ROAD_CELL = 64;
const ROAD_HALF = 2.2;
/** Farthest a road's middle can be from any point along it, with room to wander. */
const ROAD_SPAN = 1600;

export interface Surface extends Ground {
  /** 0..1, how worn the ground is by feet and wheels. */
  path: number;
}

interface Stretch {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

export interface Bridge {
  x: number;
  z: number;
  /** Direction across the water, and half the length that way. */
  turn: number;
  half: number;
  from: number;
  to: number;
}

/** What grows or lies loose on each land: chance per 7 m square. */
const GROWTH: Partial<Record<Land, readonly (readonly [PieceName, number, number, number])[]>> = {
  farmland: [
    ["datePalm", 0.02, 0.8, 1.15],
    ["broadleaf", 0.015, 0.8, 1.2],
    ["shrub", 0.03, 0.7, 1.3],
  ],
  palms: [
    ["datePalm", 0.42, 0.7, 1.25],
    ["shrub", 0.12, 0.6, 1.3],
  ],
  marsh: [
    ["reeds", 0.75, 0.7, 1.3],
    ["broadleaf", 0.012, 0.7, 1],
  ],
  meadow: [
    ["broadleaf", 0.035, 0.8, 1.4],
    ["poplar", 0.015, 0.8, 1.2],
    ["shrub", 0.07, 0.6, 1.3],
    ["boulder", 0.01, 0.5, 1.3],
  ],
  woodland: [
    ["broadleaf", 0.3, 0.75, 1.5],
    ["poplar", 0.07, 0.8, 1.3],
    ["shrub", 0.2, 0.6, 1.6],
    ["boulder", 0.015, 0.5, 1.4],
    ["deadTree", 0.01, 0.8, 1.2],
  ],
  grassland: [
    ["acacia", 0.018, 0.8, 1.3],
    ["shrub", 0.05, 0.5, 1.2],
    ["slab", 0.012, 0.5, 1.4],
  ],
  scrub: [
    ["shrub", 0.2, 0.5, 1.5],
    ["acacia", 0.05, 0.7, 1.2],
    ["thorn", 0.16, 0.8, 1.7],
    ["boulder", 0.04, 0.4, 1.6],
    ["deadTree", 0.006, 0.8, 1.1],
  ],
  goldenDunes: [
    ["thorn", 0.008, 0.8, 1.4],
    ["deadTree", 0.0015, 0.8, 1.1],
  ],
  redDunes: [
    ["thorn", 0.014, 0.8, 1.6],
    ["shrub", 0.006, 0.5, 0.9],
  ],
  stoneDesert: [
    ["slab", 0.16, 0.3, 1.5],
    ["boulder", 0.11, 0.3, 1.5],
    ["thorn", 0.05, 0.7, 1.4],
  ],
  lavaField: [
    ["lavaRock", 0.42, 0.4, 2.4],
    ["thorn", 0.01, 0.7, 1.2],
  ],
  canyon: [
    ["boulder", 0.09, 0.5, 2.6],
    ["slab", 0.06, 0.6, 2.2],
    ["thorn", 0.06, 0.8, 1.5],
    ["acacia", 0.01, 0.7, 1],
  ],
  oasis: [
    ["datePalm", 0.3, 0.8, 1.25],
    ["shrub", 0.2, 0.6, 1.3],
  ],
  cedar: [
    ["cedar", 0.3, 0.7, 1.6],
    ["boulder", 0.07, 0.5, 2],
    ["shrub", 0.06, 0.6, 1.2],
  ],
  mountains: [
    ["boulder", 0.14, 0.6, 3.2],
    ["slab", 0.08, 0.6, 2.4],
    ["cedar", 0.012, 0.6, 1.1],
    ["thorn", 0.03, 0.8, 1.4],
  ],
  peaks: [["boulder", 0.07, 0.7, 3]],
  wadi: [
    ["boulder", 0.08, 0.4, 1.3],
    ["acacia", 0.05, 0.8, 1.2],
    ["thorn", 0.1, 0.8, 1.5],
  ],
};
/** Fallen blocks at a waterfall, and what finds a foothold in the spray. */
const GORGE: readonly (readonly [PieceName, number, number, number])[] = [
  ["boulder", 0.3, 0.6, 2.1],
  ["slab", 0.16, 0.6, 1.8],
  ["shrub", 0.2, 0.6, 1.3],
];
const GROWTH_CELL = 7;
/** Trees won't stand on ground steeper than this; rocks will. */
const ROOTED_SLOPE = 0.75;
const ROCKS = new Set<PieceName>(["boulder", "slab", "lavaRock"]);

export function createWorld(seed: number) {
  const terrain = createTerrain(seed);
  const planner = createPlanner(seed, terrain);
  const placeCells = new Map<string, Place[]>();
  const roadCells = new Map<string, Road[]>();
  const stretchCells = new Map<string, Stretch[]>();
  const sites = new Map<Place, Thing[]>();

  /** Places whose levelled ground could reach into a cell. */
  function placesNear(x: number, z: number): Place[] {
    const cx = Math.floor(x / PLACE_CELL);
    const cz = Math.floor(z / PLACE_CELL);
    const key = `${cx},${cz}`;
    let list = placeCells.get(key);
    if (!list) {
      const pad = 260;
      const x0 = cx * PLACE_CELL - pad;
      const z0 = cz * PLACE_CELL - pad;
      const x1 = (cx + 1) * PLACE_CELL + pad;
      const z1 = (cz + 1) * PLACE_CELL + pad;
      list = planner.placesIn(x0, z0, x1, z1);
      for (const p of [...planner.specials, planner.home])
        if (p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1) list.push(p);
      placeCells.set(key, list);
    }
    return list;
  }

  function roadsNear(x: number, z: number): Road[] {
    const cx = Math.floor(x / PLACE_CELL);
    const cz = Math.floor(z / PLACE_CELL);
    const key = `${cx},${cz}`;
    let list = roadCells.get(key);
    if (!list) {
      const x0 = cx * PLACE_CELL;
      const z0 = cz * PLACE_CELL;
      list = planner.roadsIn(
        x0 - ROAD_SPAN,
        z0 - ROAD_SPAN,
        x0 + PLACE_CELL + ROAD_SPAN,
        z0 + PLACE_CELL + ROAD_SPAN,
      );
      roadCells.set(key, list);
    }
    return list;
  }

  /** Pieces of road close to a point, found through a fine grid. */
  function stretchesNear(x: number, z: number): Stretch[] {
    const cx = Math.floor(x / ROAD_CELL);
    const cz = Math.floor(z / ROAD_CELL);
    const key = `${cx},${cz}`;
    let list = stretchCells.get(key);
    if (!list) {
      list = [];
      const mx = (cx + 0.5) * ROAD_CELL;
      const mz = (cz + 0.5) * ROAD_CELL;
      for (const road of roadsNear(mx, mz))
        for (const [i, b] of road.points.entries()) {
          const a = road.points[i - 1];
          if (!a || Math.abs(b.x - mx) > ROAD_CELL || Math.abs(b.z - mz) > ROAD_CELL) continue;
          list.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z });
        }
      stretchCells.set(key, list);
    }
    return list;
  }
  function pathAt(x: number, z: number) {
    let nearest = 9;
    for (const s of stretchesNear(x, z)) {
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      const t = Math.min(
        1,
        Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)),
      );
      nearest = Math.min(nearest, Math.sqrt((x - s.ax - dx * t) ** 2 + (z - s.az - dz * t) ** 2));
    }
    return ramp(ROAD_HALF + 1.6, ROAD_HALF - 0.6, nearest + 0.7 * noise(seed + 80, x / 5, z / 5));
  }

  /** The ground at any point, levelled where places stand. */
  function surfaceAt(x: number, z: number): Surface {
    const g: Surface = { ...terrain.at(x, z), path: 0 };
    if (g.land === "sea") return g;
    for (const p of placesNear(x, z)) {
      const d = gap(p, { x, z });
      const blend = Math.max(22, p.radius * 0.6);
      if (d > p.radius + blend + 4) continue;
      if (!isNatural(p)) {
        // Full strength a little past the edge, easing out beyond; never reaching into water.
        const hold = ramp(p.radius + blend, p.radius + 3, d) * ramp(0, 22, g.toWater);
        if (!isWater(g.land)) g.height += (p.height - g.height) * hold;
      }
      if (p.name === "Oasis") pond(g, p, x, z, d);
      else if (p.isSettled && d < p.radius) {
        const worn = Math.min(1, noise(seed + 81, x / 9, z / 9) * 0.5 + 0.85);
        g.path = Math.max(g.path, worn * ramp(p.radius * 1.04, p.radius * 0.8, d));
      }
    }
    if (!isWater(g.land)) g.path = Math.max(g.path, pathAt(x, z));
    return g;
  }
  /** A spring-fed pool in the middle of an oasis. */
  function pond(g: Surface, p: Place, x: number, z: number, d: number) {
    const edge = p.radius * (0.25 + 0.05 * noise(seed + 82, x / 18, z / 18));
    if (d > edge + 12) return;
    g.waterLevel = p.height - 0.5;
    g.height = p.height - 2.4 * ramp(edge + 5, edge - 9, d);
    g.toWater = Math.max(0, d - edge);
    if (g.height < g.waterLevel) g.land = "lake";
  }

  const latticeCache = new Map<number, number>();
  function latticeHeight(i: number, j: number) {
    const key = (i + 2097152) * 4194304 + (j + 2097152);
    let h = latticeCache.get(key);
    if (h === undefined) {
      h = surfaceAt(i * LATTICE, j * LATTICE).height;
      if (latticeCache.size > 60000) latticeCache.clear();
      latticeCache.set(key, h);
    }
    return h;
  }
  /** Height of the drawn ground, triangle by triangle. */
  function heightAt(x: number, z: number) {
    const fx = x / LATTICE;
    const fz = z / LATTICE;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const a = latticeHeight(i, j);
    const d = latticeHeight(i + 1, j + 1);
    // Squares are split from corner (i, j) to corner (i + 1, j + 1).
    if (u > v) {
      const b = latticeHeight(i + 1, j);
      return a + (b - a) * u + (d - b) * v;
    }
    const c = latticeHeight(i, j + 1);
    return a + (c - a) * v + (d - c) * u;
  }

  const tools: SiteTools = {
    heightAt,
    waterLevelAt: (x, z) => terrain.at(x, z).waterLevel,
    shoreNear(x, z, reach) {
      for (let r = 10; r <= reach; r += 6)
        for (const [dx, dz] of COMPASS) {
          if (!isWater(terrain.at(x + dx * r, z + dz * r).land)) continue;
          // Step back to the very edge, then look for the way that deepens fastest.
          let edge = r;
          while (edge > r - 7 && isWater(terrain.at(x + dx * edge, z + dz * edge).land))
            edge -= 0.5;
          const sx = x + dx * edge;
          const sz = z + dz * edge;
          let best = { turn: 0, height: Number.POSITIVE_INFINITY };
          for (const [ox, oz] of COMPASS) {
            const { height } = terrain.at(sx + ox * 12, sz + oz * 12);
            if (height < best.height) best = { turn: Math.atan2(ox, oz), height };
          }
          return { x: sx, z: sz, turn: best.turn };
        }
      return null;
    },
  };

  function thingsOf(place: Place): Thing[] {
    let list = sites.get(place);
    if (!list) {
      list = layOut(place, seed, tools);
      sites.set(place, list);
    }
    return list;
  }

  /** Floating bridges, each measured from bank to bank. */
  function bridgesNear(x: number, z: number): Bridge[] {
    const found: Bridge[] = [];
    for (const road of roadsNear(x, z))
      for (const { from, to } of road.bridges) {
        const length = gap(from, to);
        const ux = (to.x - from.x) / length;
        const uz = (to.z - from.z) / length;
        const isDry = (d: number) => !isWater(terrain.at(from.x + ux * d, from.z + uz * d).land);
        let start = 0;
        let end = length;
        while (start < length / 2 && isDry(start + 1)) start++;
        while (end > length / 2 && isDry(end - 1)) end--;
        start -= 3;
        end += 3;
        const at = (d: number) => ({ x: from.x + ux * d, z: from.z + uz * d });
        const middle = at((start + end) / 2);
        const level = (d: number) => {
          const p = at(d);
          return terrain.at(p.x, p.z).waterLevel;
        };
        found.push({
          ...middle,
          turn: Math.atan2(ux, uz),
          half: (end - start) / 2,
          from: level(start + 3),
          to: level(end - 3),
        });
      }
    return found;
  }
  const DECK = 0.95;
  function deckHeight(b: Bridge, along: number) {
    return b.from + ((b.to - b.from) * (along + b.half)) / (2 * b.half) + DECK;
  }
  /** Height of a bridge's deck under a point, if there is one. */
  function deckAt(x: number, z: number, bridges: readonly Bridge[]) {
    for (const b of bridges) {
      const sin = Math.sin(b.turn);
      const cos = Math.cos(b.turn);
      const along = (x - b.x) * sin + (z - b.z) * cos;
      const across = (x - b.x) * cos - (z - b.z) * sin;
      if (Math.abs(across) < 1.7 && Math.abs(along) < b.half) return deckHeight(b, along);
    }
    return undefined;
  }
  function bridgeThings(b: Bridge): Thing[] {
    const n = Math.max(1, Math.round((2 * b.half) / 4));
    const step = (2 * b.half) / n;
    return Array.from({ length: n }, (_, i) => {
      const along = -b.half + (i + 0.5) * step;
      return {
        kind: "bridge" as const,
        x: b.x + Math.sin(b.turn) * along,
        y: deckHeight(b, along) - DECK,
        z: b.z + Math.cos(b.turn) * along,
        turn: b.turn,
        scale: step / 4,
      };
    });
  }

  /** Everything loose in a square: trees, bushes and rocks, clear of places and roads. */
  function growthIn(x0: number, z0: number, size: number): Thing[] {
    const found: Thing[] = [];
    const s = seed + 90;
    const bridges = bridgesNear(x0 + size / 2, z0 + size / 2);
    for (let i = Math.ceil(x0 / GROWTH_CELL); i * GROWTH_CELL < x0 + size; i++)
      for (let j = Math.ceil(z0 / GROWTH_CELL); j * GROWTH_CELL < z0 + size; j++) {
        // Never in the outer fifth of a square, which keeps neighbours from touching.
        const x = (i + 0.2 + 0.6 * random(s, i, j)) * GROWTH_CELL;
        const z = (j + 0.2 + 0.6 * random(s + 1, i, j)) * GROWTH_CELL;
        const g = surfaceAt(x, z);
        // In the river itself only rocks, and only near its edge.
        const isShallow = g.waterLevel - g.height < 1.7;
        const isGorge = (g.rocky ?? 0) > 0.3 && (!isWater(g.land) || isShallow);
        const growth = isGorge ? GORGE : GROWTH[g.land];
        if (!growth || g.path > 0.05) continue;
        let pick = random(s + 2, i, j);
        // Woods thin out into glades instead of being one even carpet.
        const thick = ramp(-0.35, 0.25, noise(s + 3, x / 70, z / 70));
        const chosen = growth.find(([kind, chance]) => {
          const k = ROCKS.has(kind) ? 1 : 0.25 + 0.95 * thick;
          pick -= chance * k;
          return pick < 0;
        });
        if (!chosen) continue;
        const [kind, , small, large] = chosen;
        if (isWater(g.land) && !ROCKS.has(kind)) continue;
        const p = { x, z };
        if (Math.sqrt(x * x + z * z) < 70) continue;
        if (placesNear(x, z).some((q) => !isNatural(q) && gap(q, p) < q.radius + 4)) continue;
        if (bridges.some((b) => gap(b, p) < b.half + 6)) continue;
        const slope = Math.max(
          Math.abs(heightAt(x + 1.5, z) - heightAt(x - 1.5, z)),
          Math.abs(heightAt(x, z + 1.5) - heightAt(x, z - 1.5)),
        );
        const isRock = ROCKS.has(kind);
        if (!isRock && slope / 3 > ROOTED_SLOPE) continue;
        const size2 = small + (large - small) * random(s + 4, i, j) ** 2;
        // Stand on the lowest ground under the foot, so nothing hangs over a slope.
        const reach = Math.min(shapeOf(kind).hx, isRock ? 9 : 0.4) * size2 * 0.7;
        const y = Math.min(
          heightAt(x, z),
          heightAt(x + reach, z),
          heightAt(x - reach, z),
          heightAt(x, z + reach),
          heightAt(x, z - reach),
        );
        found.push({ kind, x, y, z, turn: random(s + 5, i, j) * 6.283, scale: size2 });
      }
    return found;
  }

  return {
    seed,
    terrain,
    planner,
    surfaceAt,
    heightAt,
    placesNear,
    thingsOf,
    roadsNear,
    bridgesNear,
    bridgeThings,
    deckAt,
    growthIn,
  };
}
export type World = ReturnType<typeof createWorld>;

/** The field a spot of farmland belongs to: long strips beside their ditches. */
export function fieldAt(seed: number, x: number, z: number) {
  const bx = x + 14 * noise(seed + 85, x / 160, z / 160);
  const bz = z + 14 * noise(seed + 86, x / 160, z / 160);
  const block = hash(seed + 87, Math.floor(bx / 180), Math.floor(bz / 180)) & 1;
  const u = block ? bx : bz;
  const v = block ? bz : bx;
  const i = Math.floor(u / 26);
  const j = Math.floor(v / 60);
  const toEdge = Math.min(u - i * 26, (i + 1) * 26 - u, v - j * 60, (j + 1) * 60 - v);
  return { crop: hash(seed + 88, i, j) % 4, toEdge, along: u };
}
export { CITY_RADIUS };
