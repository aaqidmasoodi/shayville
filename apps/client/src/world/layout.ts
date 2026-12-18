import { type Box, blocksWalking } from "../game/collision";

/**
 * The courtyard as plain data: what stands where, and what you can bump into.
 * Meshes (courtyard.ts) and collision are both built from this, and the server can
 * load it without Three.js. Units are metres; -Z is north.
 */
export const BAY = 3.5;
export const HALF_X = 14;
export const HALF_Z = 10.5;
const DEPTH = 3.6;
const OUT_X = HALF_X + DEPTH;
const OUT_Z = HALF_Z + DEPTH;
const STOREY = 5;
const ROOF = 8.4;

export interface Block extends Box {
  color: string;
}

/** An opening in a wall panel with a pointed arch on top. */
export interface ArchShape {
  width: number;
  height: number;
  thickness: number;
  opening: number;
  spring: number;
  apex: number;
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  /** Rotation about Y in radians. */
  turn: number;
  scale: number;
}

export type Goods = "fruit" | "spices" | "brass" | "cloth" | "pottery";

export interface Stall extends Placement {
  goods: Goods;
  cloth: readonly [string, string];
}

export interface LampSpot {
  x: number;
  y: number;
  z: number;
  /** Candela at full night. */
  power: number;
}

export const ARCADE_ARCH: ArchShape = {
  width: BAY,
  height: STOREY,
  thickness: 0.6,
  opening: 2.5,
  spring: 2.5,
  apex: 4.1,
};
export const PORTAL_ARCH: ArchShape = {
  width: BAY * 2,
  height: 9.2,
  thickness: 0.9,
  opening: 4.4,
  spring: 4,
  apex: 7,
};

const PLASTER = "#d9b98c";
const PLASTER_PALE = "#e6cca2";
const EARTH = "#d2ab7a";
const TRIM = "#b98552";
const WOOD = "#6b4529";
const STONE = "#cbb595";
/** Which scanned material each block colour is drawn with; anything else is cloth. */
export const BLOCK_SURFACE: Readonly<Record<string, "brick" | "plaster" | "wood" | "bark">> = {
  [PLASTER]: "brick",
  [EARTH]: "plaster",
  [PLASTER_PALE]: "plaster",
  [TRIM]: "plaster",
  [STONE]: "brick",
  [WOOD]: "wood",
  "#523420": "wood",
  "#d8b378": "wood",
  "#5d4028": "bark",
};

export const blocks: Block[] = [];
/** Collision-only shapes, for meshes that aren't boxes. */
const solids: Box[] = [];
export const arches: Placement[] = [];
export const windows: Placement[] = [];
export const stalls: Stall[] = [];
export const palms: Placement[] = [];
export const jars: Placement[] = [];
export const sacks: Placement[] = [];
/** Lengths of cornice, battlements and doors. Local +Z faces the court. */
export const cornices: Placement[] = [];
export const merlons: Placement[] = [];
export const doorways: Placement[] = [];
export const doors: Placement[] = [];

const at = (x: number, y: number, z: number, turn = 0, scale = 1): Placement => ({
  x,
  y,
  z,
  turn,
  scale,
});

function block(
  x: readonly [number, number],
  y: readonly [number, number],
  z: readonly [number, number],
  color: string,
) {
  blocks.push({ minX: x[0], maxX: x[1], minY: y[0], maxY: y[1], minZ: z[0], maxZ: z[1], color });
}

function solid(x: number, z: number, halfX: number, halfZ: number, y0: number, y1: number) {
  solids.push({
    minX: x - halfX,
    maxX: x + halfX,
    minY: y0,
    maxY: y1,
    minZ: z - halfZ,
    maxZ: z + halfZ,
  });
}

/** Two piers and the masonry above the opening. `alongX`: the wall runs east-west. */
function archSolids(x: number, z: number, alongX: boolean, a: ArchShape) {
  const pier = (a.width - a.opening) / 4;
  const offset = a.opening / 2 + pier;
  // Includes the columns and plinths, which stand out from the wall.
  const t = a.thickness / 2 + 0.1;
  for (const side of [-offset, offset]) {
    if (alongX) solid(x + side, z, pier, t, 0, a.height);
    else solid(x, z + side, t, pier, 0, a.height);
  }
  const over = a.spring + (a.apex - a.spring) * 0.7;
  solid(x, z, alongX ? a.width / 2 : t, alongX ? t : a.width / 2, over, a.height);
}

// --- Arcade -----------------------------------------------------------------
for (let i = 0; i < 8; i++) {
  const x = -HALF_X + BAY * (i + 0.5);
  for (const side of [-1, 1]) {
    arches.push(at(x, 0, side * HALF_Z, side > 0 ? Math.PI : 0));
    archSolids(x, side * HALF_Z, true, ARCADE_ARCH);
    windows.push(at(x, 6.5, side * (HALF_Z + 1.2), side > 0 ? Math.PI : 0));
  }
}
for (let i = 0; i < 6; i++) {
  const z = -HALF_Z + BAY * (i + 0.5);
  const isPortal = i === 2 || i === 3;
  for (const side of [-1, 1]) {
    if (side > 0 && isPortal) continue;
    arches.push(at(side * HALF_X, 0, z, (-side * Math.PI) / 2));
    archSolids(side * HALF_X, z, false, ARCADE_ARCH);
    windows.push(at(side * (HALF_X + 1.2), 6.5, z, side > 0 ? -Math.PI / 2 : Math.PI / 2));
  }
}
archSolids(HALF_X, 0, false, PORTAL_ARCH);
for (const x of [-HALF_X, HALF_X]) {
  for (const z of [-HALF_Z, HALF_Z]) {
    block([x - 0.45, x + 0.45], [0, STOREY], [z - 0.45, z + 0.45], PLASTER);
  }
}

// Arcade roof, leaving the portal bay open to its full height.
block([-OUT_X, OUT_X], [STOREY, 5.3], [-OUT_Z, -HALF_Z + 0.45], TRIM);
block([-OUT_X, OUT_X], [STOREY, 5.3], [HALF_Z - 0.45, OUT_Z], TRIM);
block([-OUT_X, -HALF_X + 0.45], [STOREY, 5.3], [-HALF_Z + 0.45, HALF_Z - 0.45], TRIM);
block([HALF_X - 0.45, OUT_X], [STOREY, 5.3], [-HALF_Z + 0.45, -BAY], TRIM);
block([HALF_X - 0.45, OUT_X], [STOREY, 5.3], [BAY, HALF_Z - 0.45], TRIM);

// Upper storey, set back behind a walkway, with a parapet.
const UP = 1.2;
block([-OUT_X, OUT_X], [5.3, ROOF], [-OUT_Z, -HALF_Z - UP], PLASTER_PALE);
block([-OUT_X, OUT_X], [5.3, ROOF], [HALF_Z + UP, OUT_Z], PLASTER_PALE);
block([-OUT_X, -HALF_X - UP], [5.3, ROOF], [-HALF_Z - UP, HALF_Z + UP], PLASTER_PALE);
block([HALF_X + UP, OUT_X], [5.3, ROOF], [-HALF_Z - UP, -BAY], PLASTER_PALE);
block([HALF_X + UP, OUT_X], [5.3, ROOF], [BAY, HALF_Z + UP], PLASTER_PALE);
const LIP = 0.15;
block([-OUT_X, OUT_X], [ROOF, 8.75], [-OUT_Z, -HALF_Z - UP + LIP], TRIM);
block([-OUT_X, OUT_X], [ROOF, 8.75], [HALF_Z + UP - LIP, OUT_Z], TRIM);
block([-OUT_X, -HALF_X - UP + LIP], [ROOF, 8.75], [-HALF_Z - UP + LIP, HALF_Z + UP - LIP], TRIM);
block([HALF_X + UP - LIP, OUT_X], [ROOF, 8.75], [-HALF_Z - UP + LIP, -BAY], TRIM);
block([HALF_X + UP - LIP, OUT_X], [ROOF, 8.75], [BAY, HALF_Z + UP - LIP], TRIM);

// Cornice round the arcade and under the parapet, with battlements above. The east and
// west runs sit a centimetre lower so the mitred corners don't share a surface.
for (const [y, inset] of [
  [4.97, -0.3],
  [8.05, UP],
] as const) {
  for (let i = 0; i < 8; i++) {
    const x = -HALF_X + BAY * (i + 0.5);
    cornices.push(at(x, y, -HALF_Z - inset), at(x, y, HALF_Z + inset, Math.PI));
  }
  for (let i = 0; i < 6; i++) {
    const z = -HALF_Z + BAY * (i + 0.5);
    cornices.push(at(-HALF_X - inset, y - 0.012, z, Math.PI / 2));
    if (i !== 2 && i !== 3) cornices.push(at(HALF_X + inset, y - 0.012, z, -Math.PI / 2));
  }
}
for (let x = -14.4; x < 14.5; x += 0.9) {
  merlons.push(at(x, 8.74, -HALF_Z - UP - 0.1), at(x, 8.74, HALF_Z + UP + 0.1, Math.PI));
}
for (let z = -10.8; z < 10.9; z += 0.9) {
  merlons.push(at(-HALF_X - UP - 0.1, 8.74, z, Math.PI / 2));
  if (Math.abs(z) > BAY + 0.4) merlons.push(at(HALF_X + UP + 0.1, 8.74, z, -Math.PI / 2));
}
for (let z = -3.15; z < 3.2; z += 0.9) merlons.push(at(HALF_X - 0.3, 9.54, z, -Math.PI / 2));

// --- Outer walls, with gaps for the alley (south) and the shatranj house (east) ---
const ALLEY = [-6.85, -3.65] as const;
const WALL = 0.6;
block([-OUT_X, OUT_X], [0, STOREY], [-OUT_Z - WALL, -OUT_Z], EARTH);
block([-OUT_X - WALL, -OUT_X], [0, STOREY], [-OUT_Z, OUT_Z], EARTH);
block([-OUT_X, ALLEY[0]], [0, STOREY], [OUT_Z, OUT_Z + WALL], EARTH);
block([ALLEY[1], OUT_X], [0, STOREY], [OUT_Z, OUT_Z + WALL], EARTH);
block([ALLEY[0], ALLEY[1]], [3.6, STOREY], [OUT_Z, OUT_Z + WALL], TRIM);
const DOOR = 1.2;
block([OUT_X, OUT_X + WALL], [0, STOREY], [-OUT_Z, -DOOR], EARTH);
block([OUT_X, OUT_X + WALL], [0, STOREY], [DOOR, OUT_Z], EARTH);
block([OUT_X, OUT_X + WALL], [3, STOREY], [-DOOR, DOOR], EARTH);
block([OUT_X, OUT_X + WALL], [STOREY, 9.2], [-BAY, BAY], PLASTER);
doorways.push(at(OUT_X, 0, 0, -Math.PI / 2));
for (const side of [-1, 1]) {
  const z = side * (DOOR + 0.15);
  solid(OUT_X - 0.07, z, 0.07, 0.15, 0, 2.95);
  // Portal recess: walls hang above the arcade walkway so you can still pass under them.
  const w = side * (BAY - 0.2);
  block([HALF_X + 0.45, OUT_X], [3.7, 9.2], [w - 0.2, w + 0.2], PLASTER);
}
block([HALF_X - 0.45, OUT_X + WALL], [9.2, 9.55], [-BAY - 0.15, BAY + 0.15], TRIM);

// --- Alley ------------------------------------------------------------------
const ALLEY_END = 31;
block([ALLEY[0] - 5, ALLEY[0]], [0, 7.2], [OUT_Z + WALL, ALLEY_END], PLASTER);
block([ALLEY[1], ALLEY[1] + 6], [0, 6.2], [OUT_Z + WALL, ALLEY_END], EARTH);
block([ALLEY[0] - 5, ALLEY[1] + 6], [0, 8], [ALLEY_END, ALLEY_END + 4], PLASTER_PALE);
doors.push(at((ALLEY[0] + ALLEY[1]) / 2, 0, ALLEY_END, Math.PI));
// Beams across the alley, for the lamps to hang from.
for (const z of [15.6, 29.4]) block([ALLEY[0], ALLEY[1]], [4.3, 4.46], [z - 0.08, z + 0.08], WOOD);
for (const [z, y] of [
  [18, 3.4],
  [25, 4.1],
] as const) {
  // Projecting upper rooms on both sides of the alley.
  block([ALLEY[0], ALLEY[0] + 0.7], [y, 6.4], [z - 1.4, z + 1.4], WOOD);
  block([ALLEY[1] - 0.6, ALLEY[1]], [y - 0.3, 5.6], [z + 1.2, z + 3.6], WOOD);
}

// --- Shatranj house ---------------------------------------------------------
const ROOM = { x0: OUT_X + WALL, x1: 26.5, z: 4.2, h: 4.4 };
block([ROOM.x0, ROOM.x1], [ROOM.h, 5], [-ROOM.z, ROOM.z], WOOD);
block([ROOM.x1, ROOM.x1 + WALL], [0, 5], [-ROOM.z - WALL, ROOM.z + WALL], PLASTER);
block([ROOM.x0, ROOM.x1], [0, 5], [-ROOM.z - WALL, -ROOM.z], PLASTER);
block([ROOM.x0, ROOM.x1], [0, 5], [ROOM.z, ROOM.z + WALL], PLASTER);
// Carpeted bench along the walls, rug, and the low table with its board.
block([ROOM.x1 - 1, ROOM.x1], [0, 0.4], [-ROOM.z, ROOM.z], "#7d2f2a");
block([ROOM.x0 + 1.6, ROOM.x1 - 1], [0, 0.4], [-ROOM.z, -ROOM.z + 0.9], "#7d2f2a");
block([20.2, 24.4], [0, 0.03], [-1.7, 1.7], "#8f3a2c");
block([20.5, 24.1], [0, 0.04], [-1.4, 1.4], "#c08a45");
block([21.6, 23], [0.3, 0.4], [-0.7, 0.7], WOOD);
block([21.75, 22.85], [0, 0.3], [-0.55, 0.55], "#523420");
export const BOARD = { x: 22.3, y: 0.44, z: 0, square: 0.115 };
block([21.8, 22.8], [0.4, BOARD.y], [-0.5, 0.5], "#d8b378");
for (const z of [-1.15, 1.15]) block([21.95, 22.65], [0.03, 0.2], [z - 0.35, z + 0.35], "#2f5f68");

// --- Courtyard furniture ----------------------------------------------------
export const FOUNTAIN = { radius: 2.1, height: 0.55 };
solid(0, 0, FOUNTAIN.radius, FOUNTAIN.radius * 0.45, 0, FOUNTAIN.height);
solid(0, 0, FOUNTAIN.radius * 0.45, FOUNTAIN.radius, 0, FOUNTAIN.height);
solid(0, 0, FOUNTAIN.radius * 0.75, FOUNTAIN.radius * 0.75, 0, FOUNTAIN.height);

for (const [x, z, scale] of [
  [-7.5, -3.4, 1],
  [7.6, 3.6, 1.12],
] as const) {
  palms.push(at(x, 0, z, x, scale));
  solid(x, z, 0.25, 0.25, 0, 5);
  block([x - 0.9, x + 0.9], [0, 0.4], [z - 0.9, z + 0.9], STONE);
  block([x - 0.72, x + 0.72], [0.4, 0.44], [z - 0.72, z + 0.72], "#5d4028");
}

export const STALL = { width: 2.8, depth: 1, counter: 0.9, roof: 2.5 };
function stall(x: number, z: number, turn: number, a: string, b: string, goods: Goods) {
  stalls.push({ ...at(x, 0, z, turn), cloth: [a, b], goods });
  const sideways = Math.abs(Math.sin(turn)) > 0.5;
  const w = STALL.width / 2;
  const d = STALL.depth / 2;
  const hx = sideways ? d : w;
  const hz = sideways ? w : d;
  solid(x, z, hx + 0.08, hz + 0.08, 0, STALL.counter + 0.07);
  // Local +Z is the customer side; posts stand front and back.
  for (const sx of [-1, 1]) {
    for (const lz of [-0.75, 1]) {
      const lx = sx * (w + 0.1);
      const px = x + lx * Math.cos(turn) + lz * Math.sin(turn);
      const pz = z - lx * Math.sin(turn) + lz * Math.cos(turn);
      solid(px, pz, 0.06, 0.06, 0, STALL.roof);
    }
  }
  // Awnings are too high to walk into, but they do stop the camera passing through.
  const ax = x + 0.15 * Math.sin(turn);
  const az = z + 0.15 * Math.cos(turn);
  const along = w + 0.2;
  solid(
    ax,
    az,
    sideways ? 1.05 : along,
    sideways ? along : 1.05,
    STALL.roof - 0.3,
    STALL.roof + 0.4,
  );
  const beside = w + 0.65;
  const jx = x + beside * Math.cos(turn);
  const jz = z - beside * Math.sin(turn);
  jars.push(at(jx, 0, jz, x, 1));
  solid(jx, jz, 0.25, 0.25, 0, 0.9);
  const kx = x - beside * Math.cos(turn);
  const kz = z + beside * Math.sin(turn);
  sacks.push(at(kx, 0, kz, z, 1.1), at(kx + 0.04, 0.27, kz + 0.02, z + 1, 0.95));
  solid(kx, kz, 0.3, 0.3, 0, 0.8);
}
stall(-4.4, -7.9, 0, "#a8322a", "#ecd9b0", "fruit");
stall(1.8, -7.9, 0, "#23706e", "#ecd9b0", "spices");
stall(8, -7.9, 0, "#c98a22", "#7d2f2a", "brass");
stall(-11.3, 2.4, Math.PI / 2, "#28507e", "#ecd9b0", "cloth");
stall(3.6, 7.9, Math.PI, "#7b3560", "#e3b45c", "pottery");

for (const [x, z, s] of [
  [-12.9, -9.3, 1.1],
  [-12.2, -9.6, 0.8],
  [12.8, 9.3, 1.1],
  [12.9, 8.5, 0.85],
  [16.9, -2.1, 1],
  [16.9, 2.1, 1],
  [-6.4, 22, 0.9],
  [-4.1, 29.8, 1],
] as const) {
  jars.push(at(x, 0, z, x * z, s));
  solid(x, z, 0.26 * s, 0.26 * s, 0, 0.9 * s);
}

// Shade cloths, again only for the camera.
solid(-10.1, -6.1, 3.7, 4.2, 4.2, 6.2);
solid(9.6, 7.2, 4.2, 3.1, 4.2, 6.2);
solid((ALLEY[0] + ALLEY[1]) / 2, 23.5, 1.6, 7.1, 4.2, 5.6);

// --- Light ------------------------------------------------------------------
export const lamps: LampSpot[] = [
  { x: HALF_X, y: 5.75, z: 0, power: 46 },
  { x: 22.3, y: 3.2, z: 0, power: 26 },
  { x: -1.75, y: 2.95, z: -HALF_Z, power: 26 },
  { x: -HALF_X, y: 2.95, z: -1.75, power: 26 },
  { x: 8.75, y: 2.95, z: HALF_Z, power: 24 },
  { x: -5.25, y: 3.15, z: 15.6, power: 20 },
  { x: -5.25, y: 3.15, z: 29.4, power: 20 },
];

/** Areas under a roof get less sky light. */
export const roofed: Box[] = blocks.filter(
  (b) => b.minY >= 4.2 && b.minY <= 5 && (b.maxX - b.minX) * (b.maxZ - b.minZ) > 20,
);

export const colliders: Box[] = [...blocks, ...solids];
export const walkColliders: Box[] = colliders.filter(blocksWalking);

export const SPAWN = { x: -4.2, z: 4.4, heading: Math.PI * 0.78 };
