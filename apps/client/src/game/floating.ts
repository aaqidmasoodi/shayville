import type { PieceName, Thing } from "../worldgen/pieces";
import type { Waters } from "./swimming";

/** How deep each thing sits when it floats. Anything not listed sinks. */
const DRAFTS: Partial<Record<PieceName, number>> = { jar: 0.4, baskets: 0.14, quffa: 0, skiff: 0 };
export const draftOf = (t: Pick<Thing, "kind" | "full">): number | undefined =>
  t.full ? undefined : DRAFTS[t.kind];

/** Something loose in the water. Pure. */
export interface Drift {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  turn: number;
  /** Seconds it has lain still, aground or on the bed. */
  still: number;
}
const SINK_SPEED = 0.9;

export const launched = (t: Thing): Drift => ({
  x: t.x,
  y: t.y,
  z: t.z,
  vx: 0,
  vy: 0,
  vz: 0,
  turn: t.turn,
  still: 0,
});

/** One fixed step: carried by the current, bobbing up or sinking, until it comes to rest. */
export function stepDrift(
  d: Drift,
  draft: number | undefined,
  w: Waters,
  shove: readonly [number, number],
  dt: number,
): Drift {
  const isAfloat = draft !== undefined && w.level - w.bed > draft + 0.04;
  const rest = isAfloat ? w.level - draft : w.bed;
  const isDown = !isAfloat && d.y <= w.bed + 0.02;
  // Water takes hold of things slowly; the ground holds them fast.
  const grip = 1 - Math.exp(-(isDown ? 9 : 0.9) * dt);
  const carry = isAfloat ? 0.55 : 0.25;
  const vx = d.vx + ((isDown ? 0 : w.current[0] * carry) - d.vx) * grip + shove[0] * dt;
  const vz = d.vz + ((isDown ? 0 : w.current[1] * carry) - d.vz) * grip + shove[1] * dt;
  let { vy } = d;
  // Nothing drops faster than it would fall, even over a waterfall.
  if (isAfloat) vy += Math.max(-9.8, (rest - d.y) * 22 - vy * 3.4) * dt;
  else vy += (-SINK_SPEED - vy) * (1 - Math.exp(-4 * dt));
  const y = Math.max(w.bed, d.y + vy * dt);
  const speed = Math.hypot(vx, vz);
  return {
    x: d.x + vx * dt,
    y,
    z: d.z + vz * dt,
    vx,
    vy: y <= w.bed ? 0 : vy,
    vz,
    turn: d.turn + Math.min(0.25, speed * 0.3) * dt,
    still: isDown && speed < 0.05 ? d.still + dt : 0,
  };
}
export const isSettled = (d: Drift) => d.still > 0.8;
