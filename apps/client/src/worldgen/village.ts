import { type PieceName, snap } from "./pieces";

/**
 * How a village grows: homes with walled yards stand wall to wall in short rows, two rows
 * share a back wall, and the blocks crowd round a square with crooked lanes between them.
 * Every yard belongs to somebody, so what lies in it goes together.
 */
export interface Plotter {
  next(from?: number, to?: number): number;
  put(
    kind: PieceName,
    x: number,
    z: number,
    turn?: number,
    scale?: number,
    gap?: number,
    isExact?: boolean,
  ): boolean;
  /** Reserve bare ground, if nothing stands on it yet. */
  claim(x: number, z: number, turn: number, hx: number, hz: number, gap: number): boolean;
}

/** Yard walls come in three-metre lengths, and plots are measured in them. */
const WALL = 3;
const DEPTH = 12;
const LANE = 3;
const TAU = Math.PI * 2;

type Trade = readonly PieceName[];
/** What each household keeps. The first things matter most and are placed first. */
const TRADES: readonly Trade[] = [
  ["tannur", "waterStand", "baskets", "quern", "jar", "pottedPlant"],
  ["loom", "washLine", "waterStand", "baskets", "pottedPlant", "jar"],
  ["dyeVats", "washLine", "jar", "jar", "waterStand"],
  ["potRack", "potRack", "jar", "jar", "tannur", "jar"],
  ["dovecote", "trough", "sack", "quern", "baskets", "woodpile"],
  ["canopy", "pottedPlant", "pottedPlant", "waterStand", "tannur"],
  ["gardenBed", "gardenBed", "trough", "baskets", "tannur", "sack"],
  ["woodpile", "trough", "cart", "sack", "waterStand", "jar"],
];
const LANE_WALLS: readonly PieceName[] = [
  "yardWall",
  "yardWall",
  "yardWallWorn",
  "yardWallRug",
  "yardWallVine",
];
const ROW_HOMES: readonly PieceName[] = ["rowHouse", "rowTall", "rowDome"];

/** Puts things in a block's own frame, whichever way the block is turned. */
class Frame {
  constructor(
    private readonly to: Plotter,
    private readonly x: number,
    private readonly z: number,
    private readonly turn: number,
  ) {}
  put(kind: PieceName, px: number, pz: number, turn = 0, scale = 1, gap = 0.15) {
    const x = snap(px);
    const z = snap(pz);
    const sin = Math.sin(this.turn);
    const cos = Math.cos(this.turn);
    return this.to.put(
      kind,
      this.x + x * cos + z * sin,
      this.z - x * sin + z * cos,
      this.turn + turn,
      scale,
      gap,
      true,
    );
  }
}

const pick = <T>(to: Plotter, list: readonly T[]) => list[Math.floor(to.next(0, list.length))] as T;

/** One home: `x` is the left edge of the plot, its gate and lane on +Z, its back wall at 0. */
function home(to: Plotter, f: Frame, x: number, lengths: number, rich: number) {
  const w = lengths * WALL;
  const isRow = to.next() < 0.72;
  const wallAt = (i: number) => x + WALL * (i + 0.5);
  let yard: { x0: number; x1: number; z0: number; z1: number };
  let gate: number;
  if (isRow) {
    // The house fronts the lane, with the yard behind it and a gate beside it.
    const atLeft = to.next() < 0.5;
    const kind = to.next() < rich ? pick(to, ROW_HOMES) : "rowHouse";
    f.put(kind, atLeft ? x + WALL : x + w - WALL, DEPTH - 2.75, 0, 1, 0);
    gate = atLeft ? 2 : lengths - 3;
    for (let i = atLeft ? 2 : 0; i < (atLeft ? lengths : lengths - 2); i++)
      f.put(i === gate ? "yardGate" : pick(to, LANE_WALLS), wallAt(i), DEPTH, 0, 1, 0);
    yard = { x0: x + 0.4, x1: x + w - 0.4, z0: 0.4, z1: DEPTH - 6.3 };
  } else {
    // The house keeps to the back; you cross the yard to reach it.
    gate = Math.floor(to.next(0, lengths));
    for (let i = 0; i < lengths; i++)
      f.put(i === gate ? "yardGate" : pick(to, LANE_WALLS), wallAt(i), DEPTH, 0, 1, 0);
    const kind = lengths > 3 && to.next() < rich ? "tallHouse" : to.next() < 0.75 ? "house" : "hut";
    const deep = kind === "tallHouse" ? 4.5 : kind === "house" ? 3.25 : 2.75;
    const half = kind === "tallHouse" ? 5 : kind === "house" ? 3.75 : 2.5;
    f.put(kind, x + w / 2 + to.next(-1, 1) * Math.max(0, w / 2 - half - 0.3), deep, 0, 1, 0);
    yard = { x0: x + 0.4, x1: x + w - 0.4, z0: deep * 2 - 0.2, z1: DEPTH - 0.4 };
  }
  // A palm or a fig for shade, then the household's own things along the walls.
  const tree = to.next();
  if (tree < 0.6)
    f.put(
      tree < 0.36 ? "datePalm" : "broadleaf",
      to.next(yard.x0 + 1, yard.x1 - 1),
      to.next(yard.z0 + 1, yard.z1 - 1),
      to.next(0, TAU),
      tree < 0.36 ? 1 : 0.55,
      0.3,
    );
  const inGateway = (px: number, pz: number) =>
    !isRow && Math.abs(px - wallAt(gate)) < 1.4 && pz > DEPTH - 2.6;
  for (const kind of pick(to, TRADES))
    for (let t = 0; t < 12; t++) {
      const side = Math.floor(to.next(0, 4));
      const along = to.next(0.08, 0.92);
      const near = REACH[kind] ?? 0.5;
      const [px, pz, turn] =
        side === 0
          ? [yard.x0 + near, yard.z0 + (yard.z1 - yard.z0) * along, Math.PI / 2]
          : side === 1
            ? [yard.x1 - near, yard.z0 + (yard.z1 - yard.z0) * along, -Math.PI / 2]
            : side === 2
              ? [yard.x0 + (yard.x1 - yard.x0) * along, yard.z0 + near, 0]
              : [yard.x0 + (yard.x1 - yard.x0) * along, yard.z1 - near, Math.PI];
      if (!inGateway(px, pz) && f.put(kind, px, pz, turn)) break;
    }
}
/** How far from a wall the middle of each thing stands, so its back is against it. */
const REACH: Partial<Record<PieceName, number>> = {
  tannur: 0.8,
  washLine: 0.6,
  loom: 0.6,
  dyeVats: 1.1,
  canopy: 1.8,
  gardenBed: 0.7,
  dovecote: 1.1,
  cart: 1.8,
  woodpile: 1,
};

/** A block of homes, one row or two back to back. Returns how many it holds, or 0. */
function block(to: Plotter, x: number, z: number, turn: number, isDouble: boolean, rich: number) {
  const rows = (isDouble ? [0, 1] : [0]).map(() => {
    const plots: number[] = [];
    let left = isDouble ? 10 : 7;
    while (left >= 3) {
      const lengths = left < 6 ? left : to.next() < 0.6 ? 3 : 4;
      if (lengths > 5) break;
      plots.push(Math.min(lengths, 4));
      left -= Math.min(lengths, 4);
    }
    return plots;
  });
  const width = Math.max(...rows.map((r) => r.reduce((a, b) => a + b, 0))) * WALL;
  // A single row is centred on its own depth, so the claim fits it exactly.
  const shift = isDouble ? 0 : DEPTH / 2;
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  if (!to.claim(x, z, turn, width / 2, isDouble ? DEPTH : DEPTH / 2, LANE)) return 0;
  const f = new Frame(to, x - shift * sin, z - shift * cos, turn);
  const back = new Frame(to, x, z, turn + Math.PI);
  let homes = 0;
  rows.forEach((plots, r) => {
    const side = r ? back : f;
    let at = -width / 2;
    for (const lengths of plots) {
      for (let i = 0; i < 4; i++) side.put("partyWall", at, WALL * (i + 0.5), Math.PI / 2, 1, 0);
      home(to, side, at, lengths, rich);
      at += lengths * WALL;
      homes++;
    }
    for (let i = 0; i < 4; i++) side.put("partyWall", at, WALL * (i + 0.5), Math.PI / 2, 1, 0);
  });
  for (let i = 0; i < width / WALL; i++)
    f.put("yardWall", -width / 2 + WALL * (i + 0.5), 0, 0, 1, 0);
  return homes;
}

export interface VillageOptions {
  /** Homes start this far from the middle and end at `to`. */
  from: number;
  to: number;
  homes: number;
  /** 0 a poor hamlet, 1 a town of two-storey houses with carved balconies. */
  rich: number;
}

/** Crowd blocks round an open middle, nearest first, all more or less facing it. */
export function village(to: Plotter, { from, to: edge, homes, rich }: VillageOptions) {
  let built = 0;
  for (let t = 0; t < homes * 45 && built < homes; t++) {
    const reach = t / (homes * 45);
    const a = to.next(0, TAU);
    const isDouble = to.next() < 0.6;
    const half = isDouble ? DEPTH : DEPTH / 2;
    const r = from + half + (edge - from - 2 * half) * Math.min(1, reach * 1.3) + to.next(0, 5);
    if (r + half > edge) continue;
    const turn = a + Math.PI + (to.next() < 0.25 ? Math.PI / 2 : 0);
    built += block(to, Math.sin(a) * r, Math.cos(a) * r, snapTurn(turn), isDouble, rich);
  }
  return built;
}
const snapTurn = (a: number) => Math.round(a / (Math.PI / 12)) * (Math.PI / 12);

/** A great tree with a bench built round it. */
export function sittingTree(to: Plotter, x: number, z: number) {
  if (!to.put("broadleaf", x, z, 0, 1.15, 0)) return;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    to.put("mudBench", x + Math.sin(a) * 1.75, z + Math.cos(a) * 1.75, a, 1, 0);
  }
}

/** Kitchen gardens on the edge of the village, fenced against goats. */
export function gardens(to: Plotter, count: number, from: number, edge: number) {
  for (let n = 0, t = 0; n < count && t < count * 20; t++) {
    const a = to.next(0, TAU);
    const r = to.next(from, edge - 7);
    const turn = snapTurn(a);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (!to.claim(x, z, turn, 6, 6, 1.5)) continue;
    n++;
    const f = new Frame(to, x, z, turn);
    for (let i = -1; i <= 0; i++)
      for (let j = -2; j <= 2; j++) f.put("gardenBed", i * 4 + 2, j * 2, 0, 1, 0.1);
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < 4; i++) {
        if (side === 2 && i === 1) continue; // The way in.
        const q = (side * Math.PI) / 2;
        const along = -4.5 + i * 3;
        f.put(
          "fence",
          Math.sin(q) * 6 + Math.cos(q) * along,
          Math.cos(q) * 6 - Math.sin(q) * along,
          q,
          1,
          0,
        );
      }
  }
}
