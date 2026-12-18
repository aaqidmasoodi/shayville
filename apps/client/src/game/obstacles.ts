import { type Box, type Point2, raycastBoxes, resolveCircle } from "./collision";

/** A box turned to any angle about the vertical. Pure, like collision.ts. */
export interface Obstacle {
  x: number;
  z: number;
  sin: number;
  cos: number;
  box: Box;
}

export function obstacle(
  x: number,
  z: number,
  turn: number,
  half: readonly [number, number],
  bottom: number,
  top: number,
): Obstacle {
  const [hx, hz] = half;
  const box = { minX: -hx, maxX: hx, minZ: -hz, maxZ: hz, minY: bottom, maxY: top };
  return { x, z, sin: Math.sin(turn), cos: Math.cos(turn), box };
}

/** Knee-high things can be stepped over; anything above head height walked under. */
const KNEE = 0.4;
const HEAD = 1.8;

const toLocal = (o: Obstacle, x: number, z: number) => ({
  x: x * o.cos - z * o.sin,
  z: x * o.sin + z * o.cos,
});

/** Push a circle whose feet are at `y` out of everything it touches. */
export function pushOut(
  p: Point2,
  y: number,
  radius: number,
  obstacles: readonly Obstacle[],
  head = HEAD,
): Point2 {
  let { x, z } = p;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const o of obstacles) {
      if (o.box.maxY < y + KNEE || o.box.minY > y + head) continue;
      const a = toLocal(o, x - o.x, z - o.z);
      const b = resolveCircle(a, radius, [o.box]);
      if (a.x === b.x && a.z === b.z) continue;
      moved = true;
      x = o.x + b.x * o.cos + b.z * o.sin;
      z = o.z - b.x * o.sin + b.z * o.cos;
    }
    if (!moved) break;
  }
  return { x, z };
}

/** The highest solid top you could step onto, or are standing on, at this point. */
export function topUnder(p: Point2, y: number, obstacles: readonly Obstacle[]): number | undefined {
  let best: number | undefined;
  for (const o of obstacles) {
    const { minX, maxX, minZ, maxZ, maxY } = o.box;
    if (maxY >= y + KNEE || maxY <= (best ?? Number.NEGATIVE_INFINITY)) continue;
    const a = toLocal(o, p.x - o.x, p.z - o.z);
    if (a.x > minX && a.x < maxX && a.z > minZ && a.z < maxZ) best = maxY;
  }
  return best;
}

/** Is there space for someone this tall here? */
export const hasRoom = (
  p: Point2,
  y: number,
  height: number,
  radius: number,
  obstacles: readonly Obstacle[],
) => {
  const q = pushOut(p, y, radius, obstacles, height);
  return Math.hypot(q.x - p.x, q.z - p.z) < 0.02;
};

/** Distance along a ray to the first obstacle, or `limit`. */
export function raycastObstacles(
  from: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  limit: number,
  obstacles: readonly Obstacle[],
  pad: number,
): number {
  let nearest = limit;
  for (const o of obstacles) {
    const a = toLocal(o, from.x - o.x, from.z - o.z);
    const d = toLocal(o, dir.x, dir.z);
    nearest = raycastBoxes([a.x, from.y, a.z], [d.x, dir.y, d.z], nearest, [o.box], pad);
  }
  return nearest;
}
