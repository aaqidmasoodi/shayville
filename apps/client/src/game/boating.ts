import type { PieceName } from "../worldgen/pieces";

/** Boats you can paddle. Pure, and run on the fixed step like everything that moves. */
export interface Boat {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  turn: number;
  spin: number;
}
export interface Craft {
  name: string;
  /** Height of the floor above the waterline. */
  floor: number;
  /** Where she kneels: to the right of the middle, so the paddle clears the side, and back. */
  seat: readonly [number, number];
  /** Points that have to stay over water, as (aside, ahead). */
  hull: readonly (readonly [number, number])[];
  /** Pull of the paddle, and how it resists moving ahead, sideways and turning. */
  drive: number;
  ahead: number;
  aside: number;
  steer: number;
  swing: number;
}
const CRAFTS: Partial<Record<PieceName, Craft>> = {
  // A round basket: slow, with no keel at all, so it slides and spins.
  quffa: {
    name: "round boat",
    floor: 0.1,
    seat: [0.7, 0],
    hull: [
      [0, 1.25],
      [1.25, 0],
      [0, -1.25],
      [-1.25, 0],
      [0, 0],
    ],
    drive: 1.5,
    ahead: 0.95,
    aside: 0.95,
    steer: 3.2,
    swing: 2,
  },
  skiff: {
    name: "long boat",
    floor: 0.1,
    seat: [0.04, 0.8],
    hull: [
      [0, 3.3],
      [0.5, 1.7],
      [-0.5, 1.7],
      [0, 0],
      [0.5, -1.7],
      [-0.5, -1.7],
      [0, -3.3],
    ],
    drive: 1.7,
    ahead: 0.62,
    aside: 3.2,
    steer: 1.5,
    swing: 1.7,
  },
};
export const craftOf = (kind: PieceName): Craft | undefined => CRAFTS[kind];
export const HURRY = 1.5;

export interface Strokes {
  /** 1 ahead, -1 back. */
  ahead: number;
  /** 1 turns left, as a growing heading does. */
  turn: number;
  isHurrying: boolean;
}
export interface Water {
  level: number;
  current: readonly [number, number];
}

/** The water fell away beneath the boat by more than this: it has gone over a waterfall. */
const TIP = 0.9;
export const isTipped = (b: Boat, level: number) => b.y - level > TIP;

/** How hard the paddle pulls through one stroke, 0 to 1: pull, then lift and swing back. */
export const pull = (phase: number) => (phase < 0.5 ? Math.sin(phase * 2 * Math.PI) : 0);

/**
 * One fixed step. `phase` is where she is in the stroke; `isFree` says whether the boat could
 * lie somewhere; a bank or a pier stops it dead that way and lets it slide along the other.
 */
export function stepBoat(
  b: Boat,
  craft: Craft,
  { ahead, turn, isHurrying }: Strokes,
  phase: number,
  water: Water,
  isFree: (x: number, z: number, turn: number) => boolean,
  dt: number,
): Boat {
  const sin = Math.sin(b.turn);
  const cos = Math.cos(b.turn);
  // Everything is felt relative to the water, which is itself on the move.
  const rx = b.vx - water.current[0];
  const rz = b.vz - water.current[1];
  let along = rx * sin + rz * cos;
  let across = rx * cos - rz * sin;
  const effort = (0.35 + pull(phase) * 1.02) * (isHurrying ? HURRY : 1);
  along += ahead * (ahead < 0 ? 0.6 : 1) * craft.drive * effort * dt;
  along *= Math.exp(-craft.ahead * dt);
  across *= Math.exp(-craft.aside * dt);
  // Paddling straight on swings the bow a little from stroke to stroke.
  const yaw = turn * craft.steer * (0.6 + 0.4 * effort) + ahead * (pull(phase) - 0.318) * 0.35;
  const spin = (b.spin + yaw * dt) * Math.exp(-craft.swing * dt);

  let vx = along * sin + across * cos + water.current[0];
  let vz = along * cos - across * sin + water.current[1];
  let { x, z } = b;
  let heading = b.turn + spin * dt;
  let turning = spin;
  if (!isFree(x, z, heading) && isFree(x, z, b.turn)) {
    heading = b.turn;
    turning = 0;
  }
  if (isFree(x + vx * dt, z + vz * dt, heading)) {
    x += vx * dt;
    z += vz * dt;
  } else if (isFree(x + vx * dt, z, heading)) {
    x += vx * dt;
    vz *= -0.2;
  } else if (isFree(x, z + vz * dt, heading)) {
    z += vz * dt;
    vx *= -0.2;
  } else {
    vx *= -0.2;
    vz *= -0.2;
  }
  // It rides the surface, but can't drop faster than it would fall.
  const vy = b.vy + Math.max(-9.8, (water.level - b.y) * 60 - b.vy * 11) * dt;
  return { x, y: b.y + vy * dt, z, vx, vy, vz, turn: heading, spin: turning };
}
