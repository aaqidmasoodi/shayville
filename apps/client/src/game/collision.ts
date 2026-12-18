/**
 * Deterministic collision against axis-aligned boxes. No Three.js or DOM here on
 * purpose: the authoritative server will run this exact code.
 */
export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface Point2 {
  x: number;
  z: number;
}

/** Boxes entirely above head height or below step height don't block walking. */
const HEAD = 1.8;
const STEP_OVER = 0.15;

export const blocksWalking = (b: Box) => b.minY < HEAD && b.maxY > STEP_OVER;

/** Push a circle out of every box it overlaps. Corners slide; walls don't stick. */
export function resolveCircle(p: Point2, radius: number, boxes: readonly Box[]): Point2 {
  let { x, z } = p;
  // A few passes settle the case of being wedged between two boxes.
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const b of boxes) {
      const nx = Math.min(Math.max(x, b.minX), b.maxX);
      const nz = Math.min(Math.max(z, b.minZ), b.maxZ);
      const dx = x - nx;
      const dz = z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      moved = true;
      if (d2 > 1e-12) {
        const d = Math.sqrt(d2);
        x = nx + (dx / d) * radius;
        z = nz + (dz / d) * radius;
      } else {
        // Centre is inside the box: leave through the nearest face.
        const left = x - b.minX;
        const right = b.maxX - x;
        const back = z - b.minZ;
        const front = b.maxZ - z;
        const least = Math.min(left, right, back, front);
        if (least === left) x = b.minX - radius;
        else if (least === right) x = b.maxX + radius;
        else if (least === back) z = b.minZ - radius;
        else z = b.maxZ + radius;
      }
    }
    if (!moved) break;
  }
  return { x, z };
}

/** Distance along a ray to the first box (each grown by `pad`), or `maxDistance`. */
export function raycastBoxes(
  origin: readonly [number, number, number],
  dir: readonly [number, number, number],
  maxDistance: number,
  boxes: readonly Box[],
  pad = 0,
): number {
  let nearest = maxDistance;
  for (const b of boxes) {
    let t0 = 0;
    let t1 = nearest;
    const lo = [b.minX - pad, b.minY - pad, b.minZ - pad];
    const hi = [b.maxX + pad, b.maxY + pad, b.maxZ + pad];
    for (let a = 0; a < 3 && t0 <= t1; a++) {
      const o = origin[a] as number;
      const d = dir[a] as number;
      const l = lo[a] as number;
      const h = hi[a] as number;
      if (Math.abs(d) < 1e-9) {
        if (o < l || o > h) t1 = -1;
        continue;
      }
      const a0 = (l - o) / d;
      const a1 = (h - o) / d;
      t0 = Math.max(t0, Math.min(a0, a1));
      t1 = Math.min(t1, Math.max(a0, a1));
    }
    // t0 === 0 means we started inside the padding; ignore it rather than snapping to zero.
    if (t0 <= t1 && t0 > 0) nearest = t0;
  }
  return nearest;
}
