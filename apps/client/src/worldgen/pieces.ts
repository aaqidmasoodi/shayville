/**
 * What every placeable thing measures, so the planner can keep things apart and the player
 * can bump into them. Metres, in the thing's own frame: front is +Z. Models: art/world.py.
 */
/**
 * The building grid. Everything built, by the generator or by players, sits on steps of
 * 25 cm sideways and up and turns in steps of 15 degrees.
 */
export const GRID = 0.25;
export const TURN = Math.PI / 12;
export const snap = (v: number, step = GRID) => Math.round(v / step) * step;

export interface Solid {
  x: number;
  z: number;
  hx: number;
  hz: number;
  top: number;
  bottom?: number;
}
export interface Shape {
  /** Half the ground it claims, and where the middle of that ground is. */
  hx: number;
  hz: number;
  x?: number;
  z?: number;
  /** What you can't walk through. Omitted: the whole claim. Empty: nothing. */
  solids?: readonly Solid[];
  top?: number;
  /** Meant to touch its neighbours, like lengths of wall. */
  joins?: boolean;
  /** Stands in or over water. */
  wet?: boolean;
}

const box = (x: number, z: number, hx: number, hz: number, top: number): Solid => ({
  x,
  z,
  hx,
  hz,
  top,
});
const bothSides = (x: number, z: number, hx: number, hz: number, top: number) => [
  box(-x, z, hx, hz, top),
  box(x, z, hx, hz, top),
];

const BAY = { hx: 1.75, hz: 2.325, z: -1.875, joins: true };
const PIERS = bothSides(1.5, 0, 0.3, 0.4, 5);

export const PIECES = {
  house: { hx: 3.6, hz: 3, top: 3.5 },
  tallHouse: { hx: 4.9, hz: 4.2, top: 6.7, solids: [box(0.3, 0, 4.6, 3.2, 6.7)] },
  hut: { hx: 2.3, hz: 2.5, top: 4.4, solids: [box(0, 0, 2.1, 2.1, 4.4)] },
  stoneHouse: { hx: 3.2, hz: 2.9, top: 3.1, solids: [box(0, 0, 3.1, 2.5, 3.1)] },
  tent: {
    hx: 6.2,
    hz: 4.4,
    solids: [box(0, -2.8, 4.3, 0.15, 2), ...bothSides(4.3, 0, 0.15, 2.7, 2)],
  },
  reedHouse: { hx: 2.6, hz: 4.9, top: 3.1 },
  well: { hx: 1.4, hz: 1.8, top: 0.9, solids: [box(0, 0, 1, 1, 0.9), box(0, 1.5, 0.5, 0.3, 0.4)] },
  tower: { hx: 2.7, hz: 2.9, top: 8.7, solids: [box(0, 0, 2.4, 2.4, 8.7)] },
  curtain: { hx: 3, hz: 0.7, top: 4.9, joins: true },
  gate: { hx: 3, hz: 1.4, joins: true, solids: bothSides(2.3, 0, 0.75, 1.35, 6.5) },
  gallery: {
    hx: 3,
    hz: 1.9,
    joins: true,
    solids: [
      box(0, -1.7, 3, 0.3, 3.7),
      ...bothSides(2.9, 1.6, 0.16, 0.2, 3.7),
      ...bothSides(1, 1.6, 0.28, 0.2, 3.7),
    ],
  },
  mosque: {
    hx: 8.2,
    hz: 9.3,
    z: -0.3,
    solids: [
      box(0, -8.2, 8, 0.35, 4.9),
      ...bothSides(7.75, 0, 0.3, 8.2, 4.6),
      ...bothSides(4.5, 8.2, 3.5, 0.35, 2.6),
      box(0, 3.6, 1.3, 1.3, 0.6),
      ...[-7.6, -4.5, -1.5, 1.5, 4.5, 7.6].flatMap((x) => [
        box(x, -1, 0.4, 0.25, 4.6),
        box(x, -4.6, 0.35, 0.22, 4.6),
      ]),
    ],
  },
  // Lengths of a great court: the same arcades as src/world/courtyard.ts. +Z faces the court.
  courtBay: { ...BAY, solids: [box(0, -3.9, 1.75, 0.3, 8.7), ...PIERS] },
  courtRuin: { ...BAY, solids: [box(0, -3.9, 1.75, 0.3, 2.2), ...PIERS] },
  courtFallen: {
    ...BAY,
    solids: [box(0, -3.9, 1.75, 0.3, 1.2), ...bothSides(1.5, 0, 0.25, 0.3, 1.5)],
  },
  courtCorner: {
    hx: 2.2,
    hz: 2.2,
    joins: true,
    solids: [box(-1.9, 0, 0.3, 2.2, 8.7), box(0, -1.9, 2.2, 0.3, 8.7), box(2, 2, 0.45, 0.45, 5)],
  },
  courtGate: {
    hx: 3.5,
    hz: 2.8,
    z: -2.1,
    joins: true,
    solids: [...bothSides(2.95, -2.1, 0.55, 2.6, 9), ...bothSides(1.85, -3.9, 0.65, 0.3, 9)],
  },
  paving: { hx: 1.75, hz: 1.75, solids: [] },
  kiln: {
    hx: 4.9,
    hz: 2.8,
    top: 4,
    solids: [box(0, 0, 2.2, 2.2, 4), box(4.2, 0, 0.8, 1.6, 0.5), box(-3.2, 0.4, 0.6, 0.4, 0.4)],
  },
  fence: { hx: 1.5, hz: 0.15, top: 1.2, joins: true },
  cart: { hx: 1.2, hz: 2.4, z: 1, top: 1.2, solids: [box(0, 0, 1.15, 1.3, 1.2)] },
  wreck: {
    hx: 2.8,
    hz: 2.6,
    solids: [
      box(0, 0, 1.1, 1.3, 0.8),
      box(1.9, 1.2, 0.4, 0.35, 0.4),
      box(2.3, -1.1, 0.4, 0.4, 0.4),
    ],
  },
  quffa: { hx: 1.35, hz: 1.35, top: 0.6, wet: true },
  skiff: { hx: 0.8, hz: 3.7, top: 0.6, wet: true },
  bridge: { hx: 1.7, hz: 2, joins: true, wet: true, solids: [] },
  jetty: { hx: 1.1, hz: 3, joins: true, wet: true, solids: [] },
  campfire: { hx: 0.9, hz: 0.9, solids: [box(0, 0, 0.5, 0.5, 0.3)] },
  woodpile: { hx: 1.3, hz: 0.9, top: 1 },
  haystack: { hx: 1.8, hz: 1.8, top: 3, solids: [box(0, 0, 1.4, 1.4, 3)] },
  salt: { hx: 1.1, hz: 1.1, top: 1, solids: [box(0, 0, 0.7, 0.7, 1)] },
  hives: { hx: 1.6, hz: 1, top: 1.8, solids: [box(0, 0, 1.4, 0.6, 1.8)] },
  column: { hx: 0.6, hz: 0.6, top: 5.2, solids: [box(0, 0, 0.45, 0.45, 5.2)] },
  stump: {
    hx: 1.5,
    hz: 1.2,
    x: 0.6,
    solids: [box(0, 0, 0.5, 0.5, 1.6), box(1.2, -0.4, 0.8, 0.5, 0.5)],
  },
  ruinWall: { hx: 3.1, hz: 1.6, solids: [box(0, 0, 3, 0.45, 2.5)] },
  greatArch: {
    hx: 25.5,
    hz: 7.5,
    z: -5,
    solids: [...bothSides(9.3, -6, 0.9, 6.2, 20), ...bothSides(17.3, 0, 7.4, 1.2, 9)],
  },
  caveMouth: {
    hx: 6.8,
    hz: 4.6,
    z: -2,
    solids: [box(0, -3, 6.2, 2.2, 6), ...bothSides(3.4, -0.4, 1.8, 2, 3)],
  },
  mineHead: {
    hx: 5,
    hz: 4.4,
    z: -2.4,
    solids: [box(0, -2.6, 4.6, 2.1, 5), ...bothSides(3, -1.2, 1.6, 1.4, 2.5)],
  },
  jar: { hx: 0.35, hz: 0.35, top: 0.9 },
  sack: { hx: 0.5, hz: 0.35, top: 0.35 },
  stall: { hx: 1.7, hz: 1.5, solids: [box(0, 0, 1.4, 0.5, 1)] },
  blueStall: { hx: 1.7, hz: 1.5, solids: [box(0, 0, 1.4, 0.5, 1)] },
  goldStall: { hx: 1.7, hz: 1.5, solids: [box(0, 0, 1.4, 0.5, 1)] },
  mashal: { hx: 0.3, hz: 0.3, top: 2.4, solids: [box(0, 0, 0.12, 0.12, 2.3)] },
  brazier: { hx: 0.4, hz: 0.4, top: 0.8, solids: [box(0, 0, 0.3, 0.3, 0.8)] },
  // Village parts: art/village.py. Walls come in three-metre lengths that join.
  yardWall: { hx: 1.5, hz: 0.2, top: 2.1, joins: true },
  yardWallWorn: { hx: 1.5, hz: 0.2, top: 2.1, joins: true },
  yardWallRug: { hx: 1.5, hz: 0.2, top: 2.1, joins: true },
  yardWallVine: { hx: 1.5, hz: 0.2, top: 2.1, joins: true },
  partyWall: { hx: 1.5, hz: 0.2, top: 1.8, joins: true },
  yardGate: {
    hx: 1.5,
    hz: 0.2,
    joins: true,
    solids: [...bothSides(1.05, 0, 0.45, 0.22, 2.4), { ...box(0, 0, 0.6, 0.2, 3), bottom: 2.2 }],
  },
  rowHouse: { hx: 3, hz: 3, top: 3.5, joins: true },
  rowTall: { hx: 3, hz: 3, top: 6.5, joins: true },
  rowDome: { hx: 3, hz: 3, top: 5, joins: true },
  tannur: { hx: 1.8, hz: 0.75, solids: [box(0, 0, 0.5, 0.5, 0.8), box(1.3, 0, 0.45, 0.35, 0.5)] },
  washLine: { hx: 1.75, hz: 0.25, solids: bothSides(1.6, 0, 0.08, 0.08, 2) },
  loom: { hx: 1.1, hz: 1.3, solids: [box(0, 0, 1, 0.12, 1.9), box(0, 0.8, 0.7, 0.15, 0.36)] },
  dovecote: { hx: 1.1, hz: 1.1, top: 3.6, solids: [box(0, 0, 0.85, 0.85, 3.6)] },
  trough: { hx: 0.95, hz: 0.4, top: 0.5 },
  quern: { hx: 0.9, hz: 0.4, solids: [box(0, 0, 0.32, 0.32, 0.4)] },
  mudBench: { hx: 0.6, hz: 0.22, top: 0.44 },
  baskets: { hx: 0.65, hz: 0.65, top: 0.3 },
  dyeVats: { hx: 1.65, hz: 1, solids: [box(0, 0, 1.5, 0.5, 0.6), box(0, -0.85, 1.4, 0.1, 1.8)] },
  canopy: {
    hx: 2,
    hz: 1.65,
    solids: [...bothSides(1.7, 1.3, 0.07, 0.07, 2.4), ...bothSides(1.7, -1.3, 0.07, 0.07, 2.4)],
  },
  gardenBed: { hx: 1.5, hz: 0.6, top: 0.16, solids: [] },
  potRack: { hx: 1.1, hz: 0.35, top: 1.5 },
  waterStand: { hx: 1, hz: 0.35, top: 1.2 },
  pottedPlant: { hx: 0.3, hz: 0.3, top: 0.4 },
  spiceStall: { hx: 1.6, hz: 1.1, solids: [box(0, 0, 1.4, 0.5, 1)] },
  fruitStall: { hx: 1.6, hz: 1.1, solids: [box(0, 0, 1.4, 0.5, 1)] },
  clothStall: { hx: 1.6, hz: 1.1, solids: [box(0, 0, 1.4, 0.5, 1)] },
  copperStall: { hx: 1.6, hz: 1.1, solids: [box(0, 0, 1.4, 0.5, 1)] },
  dryFountain: { hx: 2.3, hz: 2.3, top: 1.3, solids: [box(0, 0, 2, 2, 0.6)] },
  fountain: { hx: 2.3, hz: 2.3, top: 1.3, solids: [box(0, 0, 2, 2, 0.6)] },
  datePalm: { hx: 0.5, hz: 0.5, top: 7, solids: [box(0, 0, 0.22, 0.22, 7)] },
  broadleaf: { hx: 0.6, hz: 0.6, top: 7, solids: [box(0, 0, 0.28, 0.28, 5)] },
  poplar: { hx: 0.5, hz: 0.5, top: 10, solids: [box(0, 0, 0.18, 0.18, 6)] },
  cedar: { hx: 0.7, hz: 0.7, top: 9, solids: [box(0, 0, 0.36, 0.36, 6)] },
  acacia: { hx: 0.5, hz: 0.5, top: 4, solids: [box(0, 0, 0.2, 0.2, 3)] },
  deadTree: { hx: 0.5, hz: 0.5, top: 4, solids: [box(0, 0, 0.22, 0.22, 3)] },
  shrub: { hx: 0.7, hz: 0.7, solids: [] },
  thorn: { hx: 0.6, hz: 0.6, solids: [] },
  boulder: { hx: 1.1, hz: 1, top: 0.9, solids: [box(0, 0, 0.8, 0.7, 0.9)] },
  slab: { hx: 1.3, hz: 0.9, top: 0.5, solids: [box(0, 0, 1, 0.6, 0.5)] },
  lavaRock: { hx: 1, hz: 1, top: 1.1, solids: [box(0, 0, 0.7, 0.7, 1.1)] },
  spire: { hx: 1.8, hz: 1.4, top: 7, solids: [box(0, 0, 1.2, 1, 7)] },
  reeds: { hx: 0.8, hz: 0.8, solids: [], wet: true },
} satisfies Record<string, Shape>;

export type PieceName = keyof typeof PIECES;
export const shapeOf = (kind: PieceName): Shape => PIECES[kind];

export interface Thing {
  kind: PieceName;
  x: number;
  y: number;
  z: number;
  turn: number;
  scale: number;
  /** Keeps its own shade when moved; otherwise the shade comes from where it stands. */
  tone?: number;
  /** A jar with water in it. */
  full?: boolean;
}

const WHOLE: readonly Solid[] = [];
export function solidsOf(kind: PieceName): readonly Solid[] {
  const s = shapeOf(kind);
  if (s.solids) return s.solids;
  return s.top === undefined ? WHOLE : [box(s.x ?? 0, s.z ?? 0, s.hx, s.hz, s.top)];
}

/** A rectangle lying on the ground, turned about its middle. */
export interface Rect {
  x: number;
  z: number;
  turn: number;
  hx: number;
  hz: number;
}
/** Do two turned rectangles come within `gap` of each other? Compares them on every axis. */
export function rectsMeet(p: Rect, q: Rect, gap = 0): boolean {
  const axes = (r: Rect) => {
    const sin = Math.sin(r.turn);
    const cos = Math.cos(r.turn);
    return [
      [cos, -sin],
      [sin, cos],
    ] as const;
  };
  const a = axes(p);
  const b = axes(q);
  const reach = (r: Rect, own: typeof a, [ux, uz]: readonly [number, number]) =>
    (r.hx + gap / 2) * Math.abs(own[0][0] * ux + own[0][1] * uz) +
    (r.hz + gap / 2) * Math.abs(own[1][0] * ux + own[1][1] * uz);
  return [...a, ...b].every(
    (axis) =>
      Math.abs((q.x - p.x) * axis[0] + (q.z - p.z) * axis[1]) <
      reach(p, a, axis) + reach(q, b, axis) - 1e-6,
  );
}

/** Do two things' footprints overlap? */
export function overlaps(a: Thing, b: Thing, margin = 0): boolean {
  const rect = ({ kind, x, z, turn, scale }: Thing): Rect => {
    const s = shapeOf(kind);
    const ox = (s.x ?? 0) * scale;
    const oz = (s.z ?? 0) * scale;
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);
    return {
      x: x + ox * cos + oz * sin,
      z: z - ox * sin + oz * cos,
      turn,
      hx: s.hx * scale,
      hz: s.hz * scale,
    };
  };
  return rectsMeet(rect(a), rect(b), margin);
}
