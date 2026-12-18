import { isWater, type Land } from "./land";
import { hash, noise, random } from "./noise";
import { snap } from "./pieces";
import { COMPASS, subSeed, type Terrain } from "./terrain";

/**
 * The planner. Every place claims a circle of ground, must suit the spot it stands on, and
 * gives way to more important neighbours. The rules only look at what is nearby, so any
 * part of an endless world can be planned alone and always comes out the same.
 */
export interface Place {
  x: number;
  z: number;
  name: string;
  radius: number;
  /** The level its ground is built up or cut down to, so nothing floats or sinks. */
  height: number;
  /** People live here, so roads lead to it. */
  isSettled: boolean;
}
export interface SpecialPlace extends Place {
  kind: "seal" | "wonder";
  number: number;
  hint: string;
}
interface Point {
  x: number;
  z: number;
}
export interface Road {
  a: Place;
  b: Place;
  points: Point[];
  bridges: { from: Point; to: Point }[];
}

interface Rule {
  name: string;
  lands: readonly Land[];
  radius: number;
  /** Metres to the next one of the same kind. */
  apart: number;
  settled?: boolean;
  /** Must be this close to a river or lake. */
  water?: number;
  /** Rise allowed across the site, in metres per metre. */
  steep?: number;
}

const SAND: readonly Land[] = ["goldenDunes", "redDunes"];
const WOODS: readonly Land[] = ["woodland", "cedar"];
// biome-ignore format: a table reads better one row per line
const RULES: readonly Rule[] = [
  { name: "Market town", lands: ["farmland", "grassland", "meadow"], radius: 110, apart: 2700, settled: true, water: 600 },
  { name: "Farming village", lands: ["farmland", "meadow"], radius: 60, apart: 1500, settled: true, water: 600 },
  { name: "Date farm", lands: ["palms"], radius: 40, apart: 1500, settled: true },
  { name: "Fishing village", lands: ["farmland", "palms", "meadow", "woodland", "marsh"], radius: 40, apart: 1900, settled: true, water: 110 },
  { name: "Merchant's court", lands: ["farmland", "grassland", "meadow", "palms"], radius: 36, apart: 2600, settled: true, steep: 0.3 },
  { name: "Abandoned court", lands: ["grassland", "scrub", "stoneDesert", "woodland", "goldenDunes", "meadow"], radius: 36, apart: 2400, steep: 0.35 },
  { name: "Brick kiln", lands: ["farmland"], radius: 25, apart: 2200, water: 400 },
  { name: "Reed village", lands: ["marsh"], radius: 45, apart: 1400, settled: true },
  { name: "Boat builders", lands: ["marsh", "palms"], radius: 35, apart: 2400, settled: true, water: 150 },
  { name: "Horse breeders", lands: ["grassland", "meadow"], radius: 50, apart: 2400, settled: true },
  { name: "Herders' camp", lands: ["grassland", "scrub"], radius: 30, apart: 1600 },
  { name: "Beekeepers", lands: ["meadow", "woodland"], radius: 25, apart: 2200 },
  { name: "Woodcutters", lands: WOODS, radius: 35, apart: 2000, settled: true, steep: 0.35 },
  { name: "Hunters' camp", lands: ["woodland", "cedar", "scrub"], radius: 20, apart: 1900, steep: 0.35 },
  { name: "Overgrown ruin", lands: ["woodland", "meadow", "marsh"], radius: 40, apart: 2000 },
  { name: "Caravanserai", lands: ["stoneDesert", "scrub", "goldenDunes", "saltFlat"], radius: 40, apart: 2700, settled: true },
  { name: "Bedouin camp", lands: [...SAND, "stoneDesert"], radius: 35, apart: 2000, settled: true, steep: 0.3 },
  { name: "Wrecked caravan", lands: [...SAND, "saltFlat"], radius: 20, apart: 2500, steep: 0.35 },
  { name: "Buried ruin", lands: [...SAND, "stoneDesert"], radius: 45, apart: 2300, steep: 0.3 },
  { name: "Salt works", lands: ["saltFlat"], radius: 40, apart: 1800, settled: true },
  { name: "Old well", lands: ["stoneDesert", "scrub", "saltFlat"], radius: 14, apart: 2000 },
  { name: "Watchtower", lands: ["grassland", "scrub", "canyon", "stoneDesert"], radius: 16, apart: 2300, steep: 0.4 },
  { name: "Cliff village", lands: ["canyon"], radius: 45, apart: 2000, settled: true, steep: 0.35 },
  { name: "Bandit camp", lands: ["canyon", "lavaField"], radius: 30, apart: 2100, steep: 0.35 },
  { name: "Glass gatherers", lands: ["lavaField"], radius: 25, apart: 1900, steep: 0.4 },
  { name: "Cave", lands: ["mountains", "canyon", "lavaField", "cedar"], radius: 16, apart: 1600, steep: 0.9 },
  { name: "Copper mine", lands: ["mountains"], radius: 30, apart: 2000, settled: true, steep: 0.6 },
  { name: "Mountain village", lands: ["mountains", "cedar"], radius: 45, apart: 2300, settled: true, steep: 0.5 },
];
const WIDEST = Math.max(...RULES.map((r) => r.apart));

interface Special {
  name: string;
  hint: string;
  lands: readonly Land[];
  from: number;
  radius: number;
  steep?: number;
  byTheSea?: boolean;
}
const COASTS: readonly Land[] = [
  ...SAND,
  ...WOODS,
  "marsh",
  "meadow",
  "grassland",
  "scrub",
  "saltFlat",
  "stoneDesert",
  "farmland",
  "palms",
  "canyon",
  "lavaField",
];
// biome-ignore format: a table reads better one row per line
const SEALS: readonly Special[] = [
  { name: "The Fallen Palace", hint: "A great arch in green country", from: 900, radius: 90, lands: ["farmland", "palms", "meadow", "grassland"] },
  { name: "The Lost Caravan", hint: "Swallowed by the dunes", from: 1500, radius: 50, lands: SAND, steep: 0.4 },
  { name: "The Robbers' Fort", hint: "On broken rock", from: 2000, radius: 60, lands: ["canyon", "lavaField"], steep: 0.45 },
  { name: "The Drowned Village", hint: "Deep among the reeds", from: 2000, radius: 60, lands: ["marsh"] },
  { name: "The Buried City", hint: "Streets under the stones", from: 2500, radius: 110, lands: ["stoneDesert", "saltFlat", "scrub"], steep: 0.3 },
  { name: "The Deep Caves", hint: "Under the mountains", from: 3000, radius: 40, lands: ["mountains", "cedar"], steep: 0.7 },
  { name: "The Silent Harbour", hint: "Where the land ends", from: 3000, radius: 60, lands: COASTS, byTheSea: true, steep: 0.4 },
];
/** Each world gets only some of these, so no two have the same set. */
// biome-ignore format: a table reads better one row per line
const WONDERS: readonly Special[] = [
  { name: "The Fire Mountain", hint: "It still smokes", from: 3500, radius: 200, lands: ["lavaField"], steep: 1 },
  { name: "The Mirror", hint: "Salt so flat it holds the sky", from: 2500, radius: 200, lands: ["saltFlat"] },
  { name: "The Singing Dune", hint: "It hums when the wind rises", from: 2500, radius: 150, lands: ["goldenDunes"], steep: 0.6 },
  { name: "The Red Wall", hint: "Cliffs the colour of embers", from: 2500, radius: 150, lands: ["canyon"], steep: 1 },
  { name: "The Grandfather Cedar", hint: "Older than any city", from: 3000, radius: 40, lands: ["cedar"], steep: 0.8 },
  { name: "The Stone Forest", hint: "Trees that turned to rock", from: 2500, radius: 120, lands: ["stoneDesert"] },
  { name: "The Field of a Thousand Flowers", hint: "Gone by summer", from: 2500, radius: 150, lands: ["meadow"] },
  { name: "The Whispering Wood", hint: "Easy to enter", from: 2500, radius: 150, lands: ["woodland"], steep: 0.5 },
];
const WONDERS_PER_WORLD = 5;

const CELL = 520;
const CHANCE = 0.85;
/** Open ground always left between two places. */
export const GAP = 60;
const HOME_RADIUS = 60;
/** Room for the camp to grow into a city: nothing is generated inside it. */
export const CITY_RADIUS = 300;
const ROAD_REACH = 2900;
const RING = 220;
const FARTHEST = { seal: 40000, wonder: 14000 };

export const gap = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

interface Candidate extends Place {
  apart: number;
  rank: number;
}

export function createPlanner(seed: number, terrain: Terrain) {
  const s = subSeed(seed, 1);
  const candidates = new Map<string, Candidate | null>();

  /** The level to build at, if the whole site is dry, even enough and the right land. */
  function survey(x: number, z: number, radius: number, lands: readonly Land[], steep = 0.25) {
    const middle = terrain.at(x, z);
    if (!lands.includes(middle.land)) return undefined;
    // Brooks are narrow enough to slip between the points looked at below.
    if (terrain.toBed(x, z) < radius * 1.1) return undefined;
    let low = middle.height;
    let high = middle.height;
    let right = 0;
    for (const reach of [0.5, 1, 1.25])
      for (const [dx, dz] of COMPASS) {
        const g = terrain.at(x + dx * radius * reach, z + dz * radius * reach);
        if (isWater(g.land) || g.land === "wadi" || g.rocky) return undefined;
        if (lands.includes(g.land)) right++;
        low = Math.min(low, g.height);
        high = Math.max(high, g.height);
      }
    if (right < 18 || high - low > Math.max(3, steep * 2 * radius)) return undefined;
    return snap((low + high) / 2);
  }

  function findSpecial(
    want: Special,
    kind: SpecialPlace["kind"],
    turn: number,
    found: readonly SpecialPlace[],
  ): SpecialPlace | undefined {
    const { name, hint, radius } = want;
    for (let r = want.from; r < FARTHEST[kind]; r += RING) {
      const perSide = Math.ceil((2 * r) / RING);
      const count = perSide * 4;
      const start = Math.floor(turn * count);
      for (let n = 0; n < count; n++) {
        const at = (start + n) % count;
        const along = -r + ((at % perSide) / perSide) * 2 * r;
        const side = Math.floor(at / perSide);
        const x = side === 0 ? along : side === 1 ? r : side === 2 ? -along : -r;
        const z = side === 0 ? -r : side === 1 ? along : side === 2 ? r : -along;
        if (!want.lands.includes(terrain.at(x, z).land)) continue;
        if (
          want.byTheSea &&
          !COMPASS.some(([a, b]) => terrain.at(x + a * 170, z + b * 170).land === "sea")
        )
          continue;
        if (found.some((p) => gap(p, { x, z }) < 1100 + p.radius + radius)) continue;
        const height = survey(x, z, radius, want.lands, want.steep);
        if (height === undefined) continue;
        const number = found.filter((p) => p.kind === kind).length + 1;
        return { x, z, name, hint, radius, height, isSettled: false, kind, number };
      }
    }
    return undefined;
  }
  function findSpecials(): SpecialPlace[] {
    const found: SpecialPlace[] = [];
    // Each search starts in a new direction, so the answers spread around the map.
    const seek = (kind: SpecialPlace["kind"], list: readonly Special[], most: number) => {
      const turn = random(s + 50, kind === "seal" ? 0 : 1, 0);
      for (const [i, want] of list.entries()) {
        if (found.filter((p) => p.kind === kind).length >= most) return;
        const place = findSpecial(want, kind, (turn + i * 0.381966) % 1, found);
        if (place) found.push(place);
      }
    };
    seek("seal", SEALS, SEALS.length);
    const shuffled = WONDERS.map((want, i) => ({ want, at: random(s + 60, i, 0) }))
      .sort((a, b) => a.at - b.at)
      .map((o) => o.want);
    seek("wonder", shuffled, WONDERS_PER_WORLD);
    return found;
  }
  const specials = findSpecials();

  function propose(cx: number, cz: number): Candidate | null {
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    const rank = random(s + 4, cx, cz);
    const [oasis] = terrain.oases(x0, z0, x0 + CELL, z0 + CELL);
    if (oasis) {
      const { x, z, radius } = oasis;
      const spring = terrain.at(x, z).height;
      const isDry = [0.6, 1.2, 1.6].every((k) =>
        COMPASS.every(([a, b]) => {
          const { land, toWater, height } = terrain.at(x + a * radius * k, z + b * radius * k);
          return (
            !isWater(land) && land !== "wadi" && toWater > 60 && Math.abs(height - spring) < 26
          );
        }),
      );
      if (!isDry) return null;
      const height = snap(spring);
      return { x, z, name: "Oasis", radius, height, apart: 0, isSettled: true, rank: 1 + rank };
    }
    if (random(s, cx, cz) >= CHANCE) return null;
    const x = x0 + random(s + 1, cx, cz) * CELL;
    const z = z0 + random(s + 2, cx, cz) * CELL;
    const ground = terrain.at(x, z);
    const options = RULES.filter(
      (r) => r.lands.includes(ground.land) && (!r.water || ground.toWater < r.water),
    );
    // Try the options in an order of this spot's own, and take the first that truly fits.
    const first = options.length ? hash(s + 3, cx, cz) % options.length : 0;
    for (let n = 0; n < options.length; n++) {
      const r = options[(first + n) % options.length];
      const height = r && survey(x, z, r.radius, r.lands, r.steep);
      if (!r || height === undefined) continue;
      const { name, radius, apart, settled = false } = r;
      return { x, z, name, radius, height, apart, isSettled: settled, rank };
    }
    return null;
  }
  function candidate(cx: number, cz: number): Candidate | null {
    const key = `${cx},${cz}`;
    const known = candidates.get(key);
    if (known !== undefined) return known;
    let made = propose(cx, cz);
    if (made) {
      const c = made;
      const isCity = gap(c, { x: 0, z: 0 }) < CITY_RADIUS + c.radius + GAP;
      const isSpecial = specials.some((p) => gap(p, c) < p.radius + c.radius + 150);
      if (isCity || isSpecial) made = null;
    }
    candidates.set(key, made);
    return made;
  }

  function survives(c: Candidate, cx: number, cz: number) {
    const reach = Math.ceil(WIDEST / CELL) + 1;
    for (let i = cx - reach; i <= cx + reach; i++)
      for (let j = cz - reach; j <= cz + reach; j++) {
        if (i === cx && j === cz) continue;
        const other = candidate(i, j);
        if (!other || other.rank < c.rank) continue;
        const d = gap(c, other);
        if (d < c.radius + other.radius + GAP) return false;
        if (other.name === c.name && d < c.apart) return false;
      }
    return true;
  }

  const kept = new Map<string, Place | null>();
  /** Ordinary places whose centre is in an area. */
  function placesIn(x0: number, z0: number, x1: number, z1: number): Place[] {
    const found: Place[] = [];
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const key = `${cx},${cz}`;
        let place = kept.get(key);
        if (place === undefined) {
          const c = candidate(cx, cz);
          place = c && survives(c, cx, cz) ? c : null;
          kept.set(key, place);
        }
        if (place && place.x >= x0 && place.x < x1 && place.z >= z0 && place.z < z1)
          found.push(place);
      }
    return found;
  }

  const home: Place = {
    x: 0,
    z: 0,
    name: "Your first camp",
    radius: HOME_RADIUS,
    height: snap(terrain.at(0, 0).height),
    isSettled: true,
  };

  /** A road, or nothing if deep water, high peaks or another place are in the way. */
  function route(a: Place, b: Place, others: readonly Place[]): Road | undefined {
    const length = gap(a, b);
    const steps = Math.ceil(length / 20);
    const points: Point[] = [];
    const bridges: Road["bridges"] = [];
    let wet: Point | undefined;
    for (let n = 0; n <= steps; n++) {
      const t = n / steps;
      // Roads wander a little, but always arrive.
      const sway = 260 * t * (1 - t) * noise(s + 70, (a.x + b.x + length * t) / 420, a.z / 420);
      const p = {
        x: a.x + (b.x - a.x) * t - ((b.z - a.z) / length) * sway,
        z: a.z + (b.z - a.z) * t + ((b.x - a.x) / length) * sway,
      };
      const { land, rocky } = terrain.at(p.x, p.z);
      // Nobody builds a bridge or a road by a waterfall.
      if (rocky) return undefined;
      if (land === "sea" || land === "lake" || land === "peaks") return undefined;
      if (others.some((o) => o !== a && o !== b && gap(o, p) < o.radius + 10)) return undefined;
      const before = points.at(-1);
      if (land === "river" && !wet) wet = before ?? p;
      if (land !== "river" && wet) {
        if (gap(wet, p) > 170) return undefined;
        bridges.push({ from: wet, to: p });
        wet = undefined;
      }
      points.push(p);
    }
    return bridges.length > 3 || wet ? undefined : { a, b, points, bridges };
  }

  const routes = new Map<string, Road | null>();
  /**
   * Roads whose middle lies in an area. Two settlements are joined only if no third is
   * closer to both, which gives a sparse network whose roads don't criss-cross.
   */
  function roadsIn(x0: number, z0: number, x1: number, z1: number): Road[] {
    const R = ROAD_REACH * 1.5;
    const all: Place[] = [...placesIn(x0 - R, z0 - R, x1 + R, z1 + R), ...specials, home];
    const towns = all.filter((p) => p.isSettled);
    const roads: Road[] = [];
    for (const [i, a] of towns.entries())
      for (const b of towns.slice(i + 1)) {
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1) continue;
        const d = gap(a, b);
        if (d > ROAD_REACH) continue;
        if (towns.some((c) => c !== a && c !== b && gap(a, c) < d && gap(b, c) < d)) continue;
        // The same two towns must give the same road whichever is listed first.
        const [p, q] = a.x < b.x || (a.x === b.x && a.z < b.z) ? [a, b] : [b, a];
        const key = `${p.x},${p.z},${q.x},${q.z}`;
        let road = routes.get(key);
        if (road === undefined) {
          road = route(p, q, all) ?? null;
          routes.set(key, road);
        }
        if (road) roads.push(road);
      }
    return roads;
  }

  return { specials, home, placesIn, roadsIn };
}
export type Planner = ReturnType<typeof createPlanner>;
