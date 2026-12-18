/**
 * Seeded noise built only from integer maths and plain arithmetic. Every browser and the
 * server must grow exactly the same world from a seed, and Math.sin may differ between them.
 */
export function hash(seed: number, x: number, y: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (x | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15) ^ (y | 0), 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 13), 0x165667b1);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 0 <= value < 1 */
export const random = (seed: number, x: number, y: number) => hash(seed, x, y) / 4294967296;

// Eight directions, turned off the grid: gradients along it leave straight creases.
const A = 0.9238795325112867;
const B = 0.3826834323650898;
const GX = [A, B, -B, -A, -A, -B, B, A];
const GY = [B, A, A, B, -B, -A, -A, -B];

function corner(seed: number, ix: number, iy: number, dx: number, dy: number) {
  const g = hash(seed, ix, iy) & 7;
  return (GX[g] ?? 0) * dx + (GY[g] ?? 0) * dy;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth gradient noise, about -1..1, with features one unit wide. */
export function noise(seed: number, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fade(fx);
  const top = corner(seed, ix, iy, fx, fy);
  const a = top + (corner(seed, ix + 1, iy, fx - 1, fy) - top) * u;
  const low = corner(seed, ix, iy + 1, fx, fy - 1);
  const b = low + (corner(seed, ix + 1, iy + 1, fx - 1, fy - 1) - low) * u;
  return (a + (b - a) * fade(fy)) * 1.41;
}

/** Several layers of noise, each finer and fainter than the last. About -1..1. */
export function layered(seed: number, x: number, y: number, layers: number): number {
  let sum = 0;
  let size = 1;
  let total = 0;
  for (let i = 0; i < layers; i++) {
    sum += noise(seed + i * 1013, x / size, y / size) * size;
    total += size;
    size /= 2;
  }
  return sum / total;
}

/** 0 at `from`, 1 at `to`, eased between. Works in either direction. */
export function ramp(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** Turns typed text into a seed. */
export function seedFromText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
