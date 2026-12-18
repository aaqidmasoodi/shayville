import { isWater, type Land } from "../worldgen/land";
import { layered, noise, ramp, random } from "../worldgen/noise";
import type { Thing } from "../worldgen/pieces";
import { fieldAt, type Surface, type World } from "../worldgen/world";

/** Turns the world into arrays ready for the graphics card. Runs in a worker; no Three here. */
export const LEAF = 64;
export const CELLS = 32;
export const GROVE = 256;
export const TUFT_TILE = 32;

export interface GroundTile {
  position: Float32Array;
  morphY: Float32Array;
  normal: Int8Array;
  morphNormal: Int8Array;
  color: Uint8Array;
  morphColor: Uint8Array;
  mix: Uint8Array;
  minY: number;
  maxY: number;
  water?: {
    position: Float32Array;
    depth: Float32Array;
    current: Float32Array;
    /** How broken the water is, how steeply it falls, and metres across from mid-river. */
    rush: Float32Array;
    /** Where spray hangs below a fall: x, y, z and strength. */
    spray: Float32Array;
    index: Uint16Array;
  };
}
export interface Grove {
  things: Thing[];
}
export interface Tufts {
  /** x, y, z, turn, scale, r, g, b for each plant. */
  plants: Partial<Record<TuftName, Float32Array>>;
}
export type TuftName = "grass" | "flowers" | "wheat";

type Rgb = readonly [number, number, number];
/** Two shades of each land, and how much sand, grass, rock and soil shows in it. */
const LOOK: Record<Land, readonly [string, string, readonly [number, number, number, number]]> = {
  sea: ["#b59f70", "#8d8a68", [1, 0, 0, 0]],
  lake: ["#8f8258", "#6f7050", [0, 0, 0, 1]],
  river: ["#9a8757", "#776f4d", [0, 0, 0, 1]],
  wadi: ["#cdb48a", "#bca079", [0.3, 0, 0, 0.7]],
  farmland: ["#8a8156", "#9a8460", [0, 0.6, 0, 0.4]],
  palms: ["#7f7650", "#9a8560", [0, 0.6, 0, 0.4]],
  marsh: ["#5f6346", "#716550", [0, 0.6, 0, 0.4]],
  meadow: ["#7d8353", "#958e5f", [0, 1, 0, 0]],
  woodland: ["#6b6c47", "#807352", [0, 0.85, 0, 0.15]],
  grassland: ["#ab9a69", "#968c60", [0, 0.9, 0, 0.1]],
  scrub: ["#b59b70", "#a09066", [0.1, 0.35, 0, 0.55]],
  goldenDunes: ["#d6b07a", "#c9a06c", [1, 0, 0, 0]],
  redDunes: ["#b98058", "#a9714d", [1, 0, 0, 0]],
  saltFlat: ["#eee5d2", "#dccbab", [0.15, 0, 0.35, 0.5]],
  stoneDesert: ["#b3946c", "#9a7f60", [0, 0, 0.2, 0.8]],
  lavaField: ["#443b36", "#5b4a3f", [0, 0, 0.85, 0.15]],
  canyon: ["#ac7a58", "#986a4d", [0, 0, 0.35, 0.65]],
  oasis: ["#7e7b50", "#988a5e", [0.1, 0.8, 0, 0.1]],
  cedar: ["#62664a", "#7a6e54", [0, 0.6, 0.15, 0.25]],
  mountains: ["#9a7d60", "#86705a", [0, 0, 0.75, 0.25]],
  peaks: ["#f2f1ee", "#dcdde0", [0.8, 0, 0.2, 0]],
};
const STONE: Partial<Record<Land, string>> = {
  canyon: "#9a6749",
  lavaField: "#332c29",
  mountains: "#85705c",
  peaks: "#877b70",
  cedar: "#857560",
};
const WET_STONE = linear("#7b6a55");
const CROPS = ["#a3935e", "#6c7548", "#85694e", "#7c8050"].map(linear);
const DITCH = linear("#5d5b42");
const TRACK = linear("#c4a577");

function linear(hex: string): Rgb {
  const c = [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
}
const LINEAR = Object.fromEntries(
  Object.entries(LOOK).map(([land, [a, b]]) => [land, [linear(a), linear(b)]]),
) as unknown as Record<Land, readonly [Rgb, Rgb]>;
const STONE_LINEAR = Object.fromEntries(
  Object.entries(STONE).map(([k, v]) => [k, linear(v)]),
) as Partial<Record<Land, Rgb>>;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const scaled = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

/** Colour and material of the ground. `steep` is rise over run. */
function look(seed: number, g: Surface, x: number, z: number, steep: number, step = 2) {
  const [a, b] = LINEAR[g.land];
  const broad = layered(seed + 60, x / 90, z / 90, 3);
  let color = mixRgb(a, b, Math.min(1, Math.max(0, 0.5 + broad * 1.3)));
  color = scaled(color, 1 + 0.12 * noise(seed + 61, x / 420, z / 420));
  let mix = [...LOOK[g.land][2]];
  if (g.land === "farmland") {
    const { crop, toEdge } = fieldAt(seed, x, z);
    const crops = CROPS[crop] ?? color;
    // Too fine for the far grid to hold, so strips soften into the land with distance.
    color = mixRgb(color, crops, 0.75 * ramp(1, 2.5, toEdge) * ramp(20, 4, step));
    if (step <= 2) color = mixRgb(DITCH, color, ramp(0.2, 1.6, toEdge));
    mix = crop === 2 ? [0, 0.1, 0, 0.9] : [0, 0.65, 0, 0.35];
  }
  if (g.land === "saltFlat") {
    // Dried into plates, with paler salt standing along the cracks.
    const plate =
      Math.abs(noise(seed + 62, x / 7, z / 7)) + 0.4 * Math.abs(noise(seed + 63, x / 3, z / 3));
    color = scaled(color, 0.9 + 0.22 * ramp(0.16, 0.03, plate));
  }
  if (g.land === "saltFlat") {
    // Salt settles where water once lay, never on a hillside.
    const k = ramp(0.05, 0.14, steep);
    color = mixRgb(color, LINEAR.stoneDesert[0], k);
    mix = mix.map((v, i) => v * (1 - k) + LOOK.stoneDesert[2][i as 0 | 1 | 2 | 3] * k);
  }
  const bare = STONE_LINEAR[g.land];
  if (bare) {
    const k = ramp(0.55, 0.95, steep);
    // Canyon walls show the beds the rock was laid down in.
    const band =
      g.land === "canyon" ? 1 + 0.3 * noise(seed + 64, g.height / 2.6, x / 900 + z / 700) : 1;
    color = mixRgb(color, scaled(bare, band), k);
    mix = mix.map((v, i) => v * (1 - k) + (i === 2 ? k : 0));
  }
  if (g.rocky) {
    const k = ramp(0.08, 0.5, g.rocky) * (0.3 + 0.7 * ramp(0.25, 0.75, steep));
    const beds = 1 + 0.22 * noise(seed + 64, g.height / 1.7, x / 60 + z / 45);
    color = mixRgb(color, scaled(WET_STONE, beds), k);
    mix = mix.map((v, i) => v * (1 - k) + (i === 2 ? k : 0));
  }
  if (g.path > 0) {
    color = mixRgb(color, TRACK, g.path * 0.85);
    mix = mix.map((v, i) => v * (1 - g.path) + (i === 3 ? g.path : 0));
  }
  // Damp at the water's edge, murky below it.
  if (isWater(g.land)) color = scaled(color, 1 - 0.55 * ramp(0.2, 3, g.waterLevel - g.height));
  else if (g.toWater < 7) color = scaled(color, 0.68 + 0.32 * ramp(1, 7, g.toWater));
  return { color, mix };
}

/** Evened out so colours can be stored in 8 bits without banding in the dark. */
const pack = (v: number) => Math.min(255, Math.max(0, Math.sqrt(v) * 255));

export function groundTile(world: World, level: number, tx: number, tz: number): GroundTile {
  const step = (LEAF / CELLS) * 2 ** level;
  const size = step * CELLS;
  const N = CELLS + 1;
  /** Extra points round the edge, so slopes and softened colours match the neighbours. */
  const PAD = 3;
  const M = N + 2 * PAD;
  const surfaces: Surface[] = [];
  const heights = new Float64Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const s = world.surfaceAt(tx * size + (i - PAD) * step, tz * size + (j - PAD) * step);
      surfaces.push(s);
      heights[j * M + i] = s.height;
    }
  const total = N * N + 4 * N;
  const tile: GroundTile = {
    position: new Float32Array(total * 3),
    morphY: new Float32Array(total),
    normal: new Int8Array(total * 4),
    morphNormal: new Int8Array(total * 4),
    color: new Uint8Array(total * 4),
    morphColor: new Uint8Array(total * 4),
    mix: new Uint8Array(total * 4),
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };
  const h = (i: number, j: number) => heights[(j + PAD) * M + i + PAD] ?? 0;
  const at = (i: number, j: number) => surfaces[(j + PAD) * M + i + PAD] as Surface;
  const slope = (i: number, j: number) => [
    (h(i + 1, j) - h(i - 1, j)) / (2 * step),
    (h(i, j + 1) - h(i, j - 1)) / (2 * step),
  ];
  /** Looks at every point of a grid, `by` points apart, as that grid would draw them. */
  const looks = (by: 1 | 2) => {
    const found = new Map<number, ReturnType<typeof look>>();
    for (let j = -by; j < N + by; j += by)
      for (let i = -by; i < N + by; i += by) {
        const [gx = 0, gz = 0] = slope(i, j);
        const x = tx * size + i * step;
        const z = tz * size + j * step;
        const steep = Math.sqrt(gx * gx + gz * gz);
        found.set((j + PAD) * M + i + PAD, look(world.seed, at(i, j), x, z, steep, step * by));
      }
    // Averaged with the points around, so roads and borders between lands have no teeth.
    // Up close the points are near enough together that a light touch does.
    const side = step * by <= 2 ? 0.12 : 0.25;
    return (i: number, j: number) => {
      const sum = [0, 0, 0, 0, 0, 0, 0];
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const l = found.get((j + b * by + PAD) * M + i + a * by + PAD);
          const w = (a ? side : 1 - 2 * side) * (b ? side : 1 - 2 * side);
          for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (l?.color[k] ?? 0) * w;
          for (let k = 0; k < 4; k++) sum[k + 3] = (sum[k + 3] ?? 0) + (l?.mix[k] ?? 0) * w;
        }
      return sum;
    };
  };
  const fine = looks(1);
  const coarse = looks(2);
  let hasWater = false;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i;
      const y = h(i, j);
      const [gx = 0, gz = 0] = slope(i, j);
      const length = Math.sqrt(gx * gx + gz * gz + 1);
      tile.position.set([i * step, y, j * step], o * 3);
      tile.normal.set([(-gx / length) * 127, 127 / length, (-gz / length) * 127, 0], o * 4);
      const s = at(i, j);
      if (s.height < s.waterLevel || isWater(s.land)) hasWater = true;
      const [r = 0, g = 0, b = 0, ...mix] = fine(i, j);
      tile.color.set([pack(r), pack(g), pack(b), 255], o * 4);
      tile.mix.set(
        mix.map((v) => v * 255),
        o * 4,
      );
      if (i % 2 === 0 && j % 2 === 0) {
        const [cr = 0, cg = 0, cb = 0] = coarse(i, j);
        tile.morphColor.set([pack(cr), pack(cg), pack(cb), 255], o * 4);
      }
      tile.minY = Math.min(tile.minY, y);
      tile.maxY = Math.max(tile.maxY, y);
    }
  // Where each point would be on the next coarser grid. Points slide there with distance,
  // so one level of detail turns into the next without a jump.
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i;
      const di = i % 2;
      const dj = j % 2;
      const p = (j - dj) * N + i - di;
      const q = (j + dj) * N + i + di;
      tile.morphY[o] = ((tile.position[p * 3 + 1] ?? 0) + (tile.position[q * 3 + 1] ?? 0)) / 2;
      for (let k = 0; k < 4; k++) {
        tile.morphNormal[o * 4 + k] =
          ((tile.normal[p * 4 + k] ?? 0) + (tile.normal[q * 4 + k] ?? 0)) / 2;
        if (di || dj)
          tile.morphColor[o * 4 + k] =
            ((tile.morphColor[p * 4 + k] ?? 0) + (tile.morphColor[q * 4 + k] ?? 0)) / 2;
      }
    }
  // A skirt hanging from each edge hides any hairline between neighbours.
  const drop = step * 1.5;
  for (let side = 0; side < 4; side++)
    for (let k = 0; k < N; k++) {
      const from =
        side === 0 ? k : side === 1 ? (N - 1) * N + k : side === 2 ? k * N : k * N + N - 1;
      const to = N * N + side * N + k;
      tile.position.set(tile.position.subarray(from * 3, from * 3 + 3), to * 3);
      tile.position[to * 3 + 1] = (tile.position[from * 3 + 1] ?? 0) - drop;
      tile.morphY[to] = (tile.morphY[from] ?? 0) - drop;
      for (const a of [tile.normal, tile.morphNormal, tile.color, tile.morphColor, tile.mix])
        a.set(a.subarray(from * 4, from * 4 + 4), to * 4);
    }
  if (hasWater) tile.water = waterOn(at, step, N);
  return tile;
}

function waterOn(at: (i: number, j: number) => Surface, step: number, N: number) {
  const position = new Float32Array(N * N * 3);
  const depth = new Float32Array(N * N);
  const current = new Float32Array(N * N * 2);
  const rush = new Float32Array(N * N * 3);
  const spray: number[] = [];
  const index: number[] = [];
  const wet = (s: Surface) => s.height < s.waterLevel;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const s = at(i, j);
      const o = j * N + i;
      position.set([i * step, s.waterLevel, j * step], o * 3);
      depth[o] = s.waterLevel - s.height;
      // The bank carries its neighbours' current, so the flow doesn't stall at the edge.
      const flow = [s, at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)].find(
        (c) => c.current,
      );
      current.set(flow?.current ?? [0, 0], o * 2);
      // Dry points take their neighbours' word for the level, or banks would look like falls.
      const levelAt = (a: number, b: number) => {
        const c = at(a, b);
        return wet(c) ? c.waterLevel : s.waterLevel;
      };
      const steep =
        Math.hypot(levelAt(i + 1, j) - levelAt(i - 1, j), levelAt(i, j + 1) - levelAt(i, j - 1)) /
        (2 * step);
      const broken = Math.max(s.rush ?? 0, 0.75 * ramp(0.05, 0.22, steep));
      rush.set([broken, steep, s.across ?? 0], o * 3);
      const isFoot = wet(s) && (s.rush ?? 0) > 0.55 && steep < 0.5 && i < N - 1 && j < N - 1;
      if (isFoot && (i * 7 + j * 13) % Math.max(1, Math.round(9 / step ** 2)) === 0)
        spray.push(i * step, s.waterLevel, j * step, s.rush ?? 0);
      if (i === N - 1 || j === N - 1) continue;
      const corners = [s, at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
      if (!corners.some(wet)) continue;
      // Dry corners beyond the bank may belong to other water; keep to this one's level.
      const level = Math.max(...corners.filter(wet).map((c) => c.waterLevel));
      if (corners.some((c) => Math.abs(c.waterLevel - level) > step * 0.6 + 0.6)) {
        for (const [k, c] of [o, o + 1, o + N, o + N + 1].entries())
          if (!wet(corners[k] as Surface)) position[c * 3 + 1] = level;
      }
      index.push(o, o + N, o + N + 1, o, o + N + 1, o + 1);
    }
  return {
    position,
    depth,
    current,
    rush,
    spray: new Float32Array(spray),
    index: new Uint16Array(index),
  };
}

/** Everything standing in a 256 m square. */
export function grove(world: World, tx: number, tz: number): Grove {
  const x0 = tx * GROVE;
  const z0 = tz * GROVE;
  const isIn = (p: { x: number; z: number }) =>
    p.x >= x0 && p.x < x0 + GROVE && p.z >= z0 && p.z < z0 + GROVE;
  const things = world.growthIn(x0, z0, GROVE);
  for (const p of world.placesNear(x0 + GROVE / 2, z0 + GROVE / 2))
    if (isIn(p)) things.push(...world.thingsOf(p));
  for (const b of world.bridgesNear(x0 + GROVE / 2, z0 + GROVE / 2))
    if (isIn(b)) things.push(...world.bridgeThings(b));
  return { things };
}

const GRASS: Partial<Record<Land, readonly [number, number]>> = {
  // How thick it grows, and how tall.
  meadow: [0.95, 1.1],
  grassland: [0.75, 1],
  woodland: [0.5, 0.8],
  farmland: [0.35, 0.8],
  palms: [0.4, 0.8],
  marsh: [0.6, 1.5],
  oasis: [0.6, 1],
  scrub: [0.16, 0.7],
  cedar: [0.35, 0.7],
};
const PETALS: readonly Rgb[] = ["#e9d9c0", "#d9483b", "#e7b93c", "#9a6fb0"].map(linear);
const TUFT_CELL = 1.25;

/** Grass, flowers and crops in a 32 m square, each tinted like the ground it grows from. */
export function tufts(world: World, tx: number, tz: number): Tufts {
  const { seed } = world;
  const s = seed + 120;
  const lists: Record<TuftName, number[]> = { grass: [], flowers: [], wheat: [] };
  const claimed = world.placesNear((tx + 0.5) * TUFT_TILE, (tz + 0.5) * TUFT_TILE);
  const n = Math.round(TUFT_TILE / TUFT_CELL);
  const cell = TUFT_TILE / n;
  for (let i = tx * n; i < (tx + 1) * n; i++)
    for (let j = tz * n; j < (tz + 1) * n; j++) {
      const x = (i + random(s, i, j)) * cell;
      const z = (j + random(s + 1, i, j)) * cell;
      const g = world.surfaceAt(x, z);
      const grows = GRASS[g.land];
      if (!grows || g.path > 0.25) continue;
      const roll = random(s + 2, i, j);
      const turn = random(s + 3, i, j) * 6.283;
      const size = 0.7 + 0.6 * random(s + 4, i, j);
      const y = world.heightAt(x, z);
      const { color } = look(seed, g, x, z, 0);
      let kind: TuftName = "grass";
      let tint: Rgb = scaled(color, 1.15);
      let [thick, tall] = grows;
      if (g.land === "farmland") {
        const { crop, toEdge } = fieldAt(seed, x, z);
        if (claimed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + 6)) thick = 0.3;
        else if (toEdge > 1.8 && crop === 0) {
          kind = "wheat";
          tint = [1, 1, 1];
          thick = 1;
          tall = 1;
        } else if (toEdge > 1.8 && crop !== 2) thick = 0.85;
        else if (crop === 2) thick = 0.05;
      }
      thick *= 0.55 + 0.9 * ramp(-0.3, 0.3, noise(s + 5, x / 14, z / 14));
      if (roll > thick) continue;
      const bloom = noise(s + 6, x / 22, z / 22);
      if (g.land === "meadow" && bloom > 0.12 && random(s + 7, i, j) < 0.45) {
        kind = "flowers";
        tint = PETALS[Math.floor((noise(s + 8, x / 60, z / 60) + 1) * 2)] ?? [1, 1, 1];
      }
      lists[kind].push(x, y, z, turn, size * tall, ...tint);
    }
  const plants: Tufts["plants"] = {};
  for (const kind of ["grass", "flowers", "wheat"] as const)
    if (lists[kind].length) plants[kind] = new Float32Array(lists[kind]);
  return { plants };
}
