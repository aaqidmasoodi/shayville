import { FAR, type Ground, type Land } from "./land";
import { hash, layered, noise, ramp, random } from "./noise";
import { createRivers, type Slope } from "./rivers";

/**
 * The land itself. It is reasoned out in order: mountain chains and seas, then climate,
 * then rivers that run downhill, then regions suited to their climate. Any point can be
 * asked for alone and in any order, so the world has no edge and nothing needs storing.
 * Metres; +x east, -z north. The origin is the founding site, beside a river.
 */
const REGION = 2500;
const OASIS_CELL = 1900;
/** How far from a river the land starts sloping down to it. */
const VALLEY = 240;

/** Rivers below this height come down to the sea with the land. */
const COAST = 14;
const TALLEST_FALL = 17;
/**
 * A waterfall is sharp in the river and fans out into a slope to either side, so the land
 * meets it as a gorge and not as a wall across the country.
 */
const fallLength = (edge: number) => 4.5 + 1.15 * Math.max(0, edge);

/** What a region may become. Dry country gets the most variety because there is most of it. */
const DRY: readonly Land[] = [
  "goldenDunes",
  "redDunes",
  "saltFlat",
  "stoneDesert",
  "lavaField",
  "canyon",
];
const MILD: readonly Land[] = ["grassland", "scrub", "woodland", "canyon", "stoneDesert"];
const WET: readonly Land[] = ["meadow", "woodland", "grassland"];

/** Eight directions, for looking around a point. */
export const COMPASS = [
  [1, 0],
  [0.7, 0.7],
  [0, 1],
  [-0.7, 0.7],
  [-1, 0],
  [-0.7, -0.7],
  [0, -1],
  [0.7, -0.7],
] as const;

/** Distance from zero without the sharp point, so crests are soft enough to draw. */
const rounded = (v: number) => Math.sqrt(v * v + 0.004);

interface Region {
  x: number;
  z: number;
  bonus: number;
  land: Land;
  rain: number;
}

export function createTerrain(seed: number) {
  const regions = new Map<string, Region[]>();

  /** Rain, about -0.5 dry to 0.5 wet. */
  const rainAt = (x: number, z: number) => layered(seed + 21, x / 8500, z / 8500, 2);

  /** The broad shape of the land, before rivers and local detail. */
  function shape(x: number, z: number) {
    const continent = layered(seed + 1, x / 12000, z / 12000, 3) + 0.13;
    // Mountains follow the lines where noise crosses zero, which makes chains, not blobs.
    const line = Math.abs(
      noise(seed + 2, x / 8200, z / 8200) + 0.1 * noise(seed + 3, x / 1900, z / 1900),
    );
    const uplift =
      ramp(0.15, 0.025, line) *
      ramp(-0.12, 0.12, noise(seed + 4, x / 11000, z / 11000)) *
      ramp(0.03, 0.14, continent);
    return { low: continent * 190, uplift };
  }
  function slopeAt(x: number, z: number): Slope {
    const { low, uplift } = shape(x, z);
    return {
      // Mountains by the sea are cut by deep valleys, so rivers come down to it by degrees.
      height: low + Math.min(300 * uplift, 5 * Math.max(0, low - COAST)),
      rain: 0.25 + 1.5 * ramp(-0.1, 0.3, rainAt(x, z)) + 1.6 * uplift,
    };
  }
  const rivers = createRivers(seed + 100, slopeAt);

  function choices(cx: number, cz: number) {
    const x = (cx + 0.15 + 0.7 * random(seed + 5, cx, cz)) * REGION;
    const z = (cz + 0.15 + 0.7 * random(seed + 6, cx, cz)) * REGION;
    const rain = rainAt(x, z) + 0.06 * (random(seed + 7, cx, cz) - 0.5);
    const list = rain < 0.03 ? DRY : rain < 0.15 ? MILD : WET;
    const land = list[hash(seed + 8, cx, cz) % list.length] ?? "grassland";
    return { x, z, rain, list, land };
  }
  function region(cx: number, cz: number): Region {
    const { x, z, rain, list, land: first } = choices(cx, cz);
    // Avoid repeating the neighbours to the west and north.
    const taken = [choices(cx - 1, cz).land, choices(cx, cz - 1).land];
    let land = first;
    for (let n = 1; n < list.length && taken.includes(land); n++)
      land = list[(list.indexOf(land) + 1) % list.length] ?? land;
    return { x, z, rain, land, bonus: 800 * random(seed + 9, cx, cz) };
  }
  function regionAt(x: number, z: number) {
    const bend = (s: number) =>
      420 * noise(seed + s, x / 1700, z / 1700) + 70 * noise(seed + s + 1, x / 260, z / 260);
    const wx = x + bend(10);
    const wz = z + bend(12);
    const cx = Math.floor(wx / REGION);
    const cz = Math.floor(wz / REGION);
    const key = `${cx},${cz}`;
    let list = regions.get(key);
    if (!list) {
      list = [];
      for (let i = cx - 2; i <= cx + 2; i++)
        for (let j = cz - 2; j <= cz + 2; j++) list.push(region(i, j));
      regions.set(key, list);
    }
    let best = list[0] as Region;
    let first = Number.POSITIVE_INFINITY;
    let second = Number.POSITIVE_INFINITY;
    for (const r of list) {
      const d = Math.sqrt((wx - r.x) ** 2 + (wz - r.z) ** 2) - r.bonus;
      if (d < first) {
        second = first;
        first = d;
        best = r;
      } else if (d < second) second = d;
    }
    return { land: best.land, rain: best.rain, inside: ramp(0, 420, second - first) };
  }

  function waterNear(x: number, z: number) {
    const [bx, bz] = rivers.bend(x, z);
    let edge = FAR;
    let nearest = FAR;
    let flow = 0;
    /** Sums over every river near, so that where two meet the current turns smoothly. */
    let flowX = 0;
    let flowZ = 0;
    let rush = 0;
    let rocky = 0;
    let pool = 0;
    let across = 0;
    let width = 1;
    let kind: "river" | "wadi" | "lake" | undefined;
    // Where two waters meet their levels are mixed, so banks never jump.
    let levels = 0;
    let weights = 0;
    for (const s of rivers.near(bx, bz)) {
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      const length2 = dx * dx + dz * dz;
      const t = length2
        ? Math.min(1, Math.max(0, ((bx - s.ax) * dx + (bz - s.az) * dz) / length2))
        : 0;
      const d =
        Math.sqrt((bx - s.ax - dx * t) ** 2 + (bz - s.az - dz * t) ** 2) -
        (s.wa + (s.wb - s.wa) * t);
      if (d < VALLEY) {
        const w = ((VALLEY - d) / (6 + Math.max(0, d))) ** 2;
        const { levelFrom = 0, levelTo = 1 } = s;
        const run = Math.min(1, Math.max(0, (t - levelFrom) / (levelTo - levelFrom)));
        let level = s.la + (s.lb - s.la) * run;
        const length = Math.sqrt(length2);
        let pace = length ? Math.min(1.6, 0.55 + (14 * Math.abs(s.la - s.lb)) / length) : 0;
        if (s.fall) {
          const { at, drop } = s.fall;
          const half = s.wa + (s.wb - s.wa) * t;
          // Metres past the lip, which is worn back in the middle like a horseshoe.
          const past =
            (t - at) * length - 5 * ramp(-half, 0, d) + 3.6 * noise(seed + 19, x / 15, z / 15);
          const long = fallLength(d);
          level = s.la + (s.lb + drop - s.la) * run - drop * ramp(0, long, past);
          const strength = Math.min(1, drop / 8) * (d < edge ? 1 : 0);
          const isInside = d < 2 ? 1 : 0;
          rush = Math.max(rush, isInside * strength * ramp(0, 3, past) * ramp(30, 5, past));
          pool = Math.max(pool, isInside * strength * ramp(1, 6, past) * ramp(26, 12, past));
          rocky = Math.max(
            rocky,
            strength * ramp(75, 12, d) * ramp(-22, -3, past) * ramp(long + 26, long * 0.8, past),
          );
          pace += 1.6 * ramp(-26, 0, past) * ramp(30, 6, past);
        }
        levels += w * level;
        weights += w;
        if (s.kind === "river" && length) {
          const way = (s.la >= s.lb ? pace : -pace) / length;
          flowX += w * dx * way;
          flowZ += w * dz * way;
        }
      }
      // Where running water rises in a dry bed or joins one, it is the water that shows.
      const rank = s.kind === "wadi" ? Math.max(d, -0.01) : d;
      if (rank < nearest) {
        nearest = rank;
        edge = d;
        flow = s.flow;
        kind = s.kind;
        width = s.wa + (s.wb - s.wa) * t;
        if (length2) across = ((bx - s.ax) * dz - (bz - s.az) * dx) / Math.sqrt(length2);
      }
    }
    const level = weights ? levels / weights : 0;
    const along = weights ? ([flowX / weights, flowZ / weights] as const) : ([0, 0] as const);
    return { edge, level, flow, kind, along, rush, rocky, pool, across, width };
  }

  /** Rivers are drawn straight and then bent; this bends a direction the same way. */
  function bentBack(x: number, z: number, [fx, fz]: readonly [number, number]) {
    const speed = Math.sqrt(fx * fx + fz * fz);
    if (speed < 0.01) return [0, 0] as const;
    const STEP = 4;
    const [ox, oz] = rivers.bend(x, z);
    const [ax, az] = rivers.bend(x + STEP, z);
    const [bx, bz] = rivers.bend(x, z + STEP);
    const a = (ax - ox) / STEP;
    const b = (bx - ox) / STEP;
    const c = (az - oz) / STEP;
    const d = (bz - oz) / STEP;
    const size = a * d - b * c;
    const way = size < 0 ? -1 : 1;
    const wx = (d * fx - b * fz) * way;
    const wz = (a * fz - c * fx) * way;
    const k = speed / Math.max(0.001, Math.sqrt(wx * wx + wz * wz));
    return [wx * k, wz * k] as const;
  }

  /** Centre of the oasis in a square, if it has one. */
  function oasisIn(cx: number, cz: number) {
    if (random(seed + 31, cx, cz) > 0.5) return undefined;
    const x = (cx + 0.2 + 0.6 * random(seed + 32, cx, cz)) * OASIS_CELL;
    const z = (cz + 0.2 + 0.6 * random(seed + 33, cx, cz)) * OASIS_CELL;
    return { x, z, radius: 80 + 70 * random(seed + 34, cx, cz) };
  }
  function oasisAt(x: number, z: number) {
    const o = oasisIn(Math.floor(x / OASIS_CELL), Math.floor(z / OASIS_CELL));
    if (!o) return 0;
    const d = Math.sqrt((x - o.x) ** 2 + (z - o.z) ** 2) + 22 * noise(seed + 35, x / 45, z / 45);
    return ramp(o.radius, o.radius * 0.55, d);
  }

  /** Local bumps that give each region its own feel underfoot. */
  function bumps(land: Land, x: number, z: number): number {
    switch (land) {
      case "goldenDunes": {
        const crest = 1 - rounded(noise(seed + 41, (x + z * 0.4) / 130, z / 330));
        return 24 * crest * crest;
      }
      case "redDunes": {
        // Long parallel ridges, hundreds of metres apart.
        const crest = 1 - rounded(noise(seed + 42, (x - z * 0.25) / 260, z / 2100));
        return 46 * crest * crest * crest;
      }
      case "canyon": {
        const n = layered(seed + 43, x / 420, z / 420, 3);
        return 26 * ramp(-0.05, 0.01, n) + 30 * ramp(0.13, 0.18, n);
      }
      case "lavaField":
        return (
          14 * Math.abs(layered(seed + 44, x / 120, z / 120, 3)) +
          5 * noise(seed + 45, x / 24, z / 24)
        );
      case "woodland":
        return 26 * (0.5 + noise(seed + 46, x / 380, z / 380));
      case "meadow":
        return 12 * (0.5 + noise(seed + 46, x / 520, z / 520));
      case "stoneDesert":
        return 5 + 4 * noise(seed + 47, x / 60, z / 60);
      case "saltFlat":
        return 0;
      default:
        return 7 * (0.5 + noise(seed + 48, x / 300, z / 300));
    }
  }

  function raw(x: number, z: number): Ground {
    const { low, uplift } = shape(x, z);
    const open0 = low + 5 * noise(seed + 14, x / 240, z / 240) * ramp(30, 0, low);
    const sea = (height: number): Ground => ({
      land: "sea",
      height: Math.max(-30, height),
      waterLevel: 0,
      toWater: 0,
    });
    if (low < -8) return sea(open0);
    const water = waterNear(x, z);
    // The coast is ragged, but runs smoothly past a river's mouth so the river reaches it.
    const shore = low + (open0 - low) * ramp(0, 110, water.edge);
    if (shore < 0) return sea(shore);
    // Rivers come down to the sea's level by the time they reach the coast.
    const above = water.level;
    const isFalling = ramp(4, 8, above - COAST);
    // The land here slopes about 1 in 20. A big drop is taken in a leap, with the country easing
    // down to either side, below a long cascade if one leap isn't enough.
    const past = Math.max(0, shore - COAST);
    const leap = Math.min(TALLEST_FALL, Math.max(0, above - COAST));
    const spread = 0.02 + (leap / 45) * (1 + Math.max(0, water.edge) / 4.5);
    const steps = isFalling * (leap * ramp(0, spread, past) + 14 * past);
    water.level = Math.min(above, shore + 0.2 * past + steps);
    const high = isFalling * Math.min(1, (above - COAST) / 8);
    if (water.kind === "river" && high > 0) {
      const foot = ramp(2, -1, water.edge) * ramp(COAST + 0.16, COAST, shore) * high;
      water.rush = Math.max(water.rush, foot * ramp(12.3, 13.8, shore));
      water.pool = Math.max(water.pool, foot * ramp(12.5, 13.4, shore));
      const beside = ramp(75, 12, water.edge) * ramp(12.6, 13.7, shore);
      water.rocky = Math.max(
        water.rocky,
        high * beside * ramp(COAST + spread + 1.2, COAST + spread * 0.9, shore),
      );
    }
    // The bank stands a little above the water and carries on smoothly under it.
    const bank = water.level + 0.8 * ramp(0, 5, shore);
    if (water.edge < 0 && water.kind) {
      const { width, across } = water;
      const deep =
        water.kind === "wadi" ? 1.5 : water.kind === "lake" ? 7 : Math.min(3.5, 1.6 + width * 0.15);
      const height =
        bank - (deep + 3 * water.pool) * ramp(0, -Math.min(14, width * 0.8), water.edge);
      // A wadi's bed stays dry.
      const waterLevel = water.level - (water.kind === "wadi" ? 3 : 0);
      const current = water.kind === "river" ? bentBack(x, z, water.along) : undefined;
      const { rush, rocky } = water;
      const ground: Ground = {
        land: water.kind,
        height,
        waterLevel,
        toWater: 0,
        rush,
        rocky,
        across,
      };
      return current ? { ...ground, current } : ground;
    }
    const toWater = water.kind === "wadi" ? FAR : water.edge;
    const region = regionAt(x, z);
    const ridge = 1 - 1.7 * Math.abs(layered(seed + 15, x / 1000, z / 1000, 4));
    const rise = 300 * uplift + 260 * uplift * uplift * Math.max(0, ridge);
    const calm = ramp(0, 260, water.edge) * ramp(1, 14, shore) * region.inside * (1 - uplift);
    const open = shore + rise + bumps(region.land, x, z) * calm;
    const isValley = water.edge < VALLEY;
    // Where the country lies lower than the river, a level bank keeps the water in.
    const rim = open < bank ? 30 : 0;
    // Rock breaks into ledges and blocks; soil lies smooth.
    const { rocky } = water;
    const broken = rocky
      ? rocky * ramp(1, 9, water.edge) * (3.2 * layered(seed + 18, x / 11, z / 11, 2) + 0.8)
      : 0;
    const height =
      (isValley ? bank + (open - bank) * ramp(rim, VALLEY, water.edge) : open) + broken;
    const isWet = isValley && water.kind !== "wadi";
    const waterLevel = isWet ? Math.min(water.level, height - 0.3) : isValley ? water.level - 3 : 0;
    const at = (land: Land): Ground => ({
      land,
      height,
      waterLevel,
      toWater,
      rocky,
      across: water.across,
    });

    const patch = noise(seed + 16, x / 330, z / 330);
    if (uplift > 0.3) {
      if (rise > 330 + 40 * patch) return at("peaks");
      return at(region.rain > 0 && patch < 0.35 ? "cedar" : "mountains");
    }
    if (shore < 9 + 8 * patch && toWater < 520 + 300 * patch) return at("marsh");
    if (water.kind !== "wadi" && water.flow >= 6) {
      const strip = (50 + 62 * Math.sqrt(Math.min(water.flow, 45))) * (1 + 0.7 * patch);
      if (toWater < strip)
        return at(noise(seed + 17, x / 210, z / 210) > 0.16 ? "palms" : "farmland");
    }
    if (DRY.includes(region.land) && region.inside > 0.5 && oasisAt(x, z) > 0.4) return at("oasis");
    return at(region.land);
  }

  /** The best place to start a city: level ground by a good river, varied country around. */
  function findHome() {
    let best = { x: 0, z: 0, score: 0 };
    for (let reach = 14; reach <= 56 && best.score === 0; reach *= 2)
      for (let i = -reach; i <= reach; i++)
        for (let j = -reach; j <= reach; j++) {
          const n = rivers.node(i, j);
          if (n.height < 10 || n.height > 70 || !rivers.down(n)) continue;
          const flow = rivers.flow(n);
          if (flow < 9) continue;
          // Undo the bend to find where this point of the river really lies.
          let x = n.x;
          let z = n.z;
          for (let k = 0; k < 6; k++) {
            const [bx, bz] = rivers.bend(x, z);
            x += n.x - bx;
            z += n.z - bz;
          }
          for (const [ox, oz] of COMPASS) {
            const hx = x + ox * 160;
            const hz = z + oz * 160;
            const isGreen = [0, 45].every((r) =>
              COMPASS.every(([a, b]) => {
                const { land } = raw(hx + a * r, hz + b * r);
                return land === "farmland" || land === "palms";
              }),
            );
            if (!isGreen) continue;
            const seen = new Set<Land>();
            for (const r of [700, 1500, 2600, 4000])
              for (const [a, b] of COMPASS) seen.add(raw(hx + a * r, hz + b * r).land);
            const score = seen.size * 3 + Math.min(flow, 30) / 10;
            if (score > best.score) best = { x: hx, z: hz, score };
            break;
          }
        }
    return best;
  }
  const home = findHome();

  return {
    at: (x: number, z: number): Ground => raw(x + home.x, z + home.z),
    /** Metres to the nearest river, lake or dry bed; less than nothing inside one. */
    toBed: (x: number, z: number) => waterNear(x + home.x, z + home.z).edge,
    /** Oases whose centre lies in a square of the map. */
    oases(x0: number, z0: number, x1: number, z1: number) {
      const found: { x: number; z: number; radius: number }[] = [];
      for (let i = Math.floor((x0 + home.x) / OASIS_CELL); i * OASIS_CELL <= x1 + home.x; i++)
        for (let j = Math.floor((z0 + home.z) / OASIS_CELL); j * OASIS_CELL <= z1 + home.z; j++) {
          const o = oasisIn(i, j);
          if (!o || raw(o.x, o.z).land !== "oasis") continue;
          const x = o.x - home.x;
          const z = o.z - home.z;
          if (x >= x0 && x < x1 && z >= z0 && z < z1) found.push({ x, z, radius: o.radius });
        }
      return found;
    },
    home,
    rivers,
  };
}

export type Terrain = ReturnType<typeof createTerrain>;

/** A seed for one purpose that won't line up with the land's own noise. */
export const subSeed = (seed: number, purpose: number) => hash(seed, purpose, 7919);
