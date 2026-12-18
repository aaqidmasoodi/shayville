import { type Box, type Point2, resolveCircle } from "./collision";
import type { MoveIntent } from "./input";

export const WALK_SPEED = 1.55;
export const RUN_SPEED = 4.2;
export const PLAYER_RADIUS = 0.32;

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Radians; 0 faces +Z. */
  heading: number;
  /** How fast she is turning, in radians a second. */
  spin?: number;
}

/** Signed shortest turn from a to b, in -PI..PI. */
export function angleDelta(a: number, b: number): number {
  const d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) return d - Math.PI * 2;
  if (d < -Math.PI) return d + Math.PI * 2;
  return d;
}

/** Decides where a step from one point to another really ends. */
export type Settle = (to: Point2, from: Point2) => Point2;

/** How she gets about in her present stance. */
export interface Gait {
  /** Fastest she can turn, in radians a second. */
  turn: number;
  /** Flat on the ground it is easier to back away than to turn right round. */
  backsUp?: boolean;
  /** Keeps her turned one way whichever way she moves, as when pulling something. */
  facing?: number | undefined;
  /** How well her feet grip, 0 to 1: little to push against in mid-air. */
  grip?: number;
}
const WALKING: Gait = { turn: 4 };
/** How quickly a turn gathers and dies away. */
const TURN_EASE = 11;

/**
 * Advance the player by one fixed step. `cameraYaw` makes input camera-relative. A body has
 * weight: she turns at a limited rate and walks the way she faces, so a change of direction
 * is an arc, and a complete one starts with stepping round on the spot.
 */
export function stepPlayer(
  s: PlayerState,
  intent: MoveIntent,
  speed: number,
  cameraYaw: number,
  ground: readonly Box[] | Settle,
  dt: number,
  { turn, backsUp = false, facing, grip = 1 }: Gait = WALKING,
): PlayerState {
  const sin = Math.sin(cameraYaw);
  const cos = Math.cos(cameraYaw);
  let wantX = (intent.x * cos - intent.z * sin) * speed;
  let wantZ = (-intent.x * sin - intent.z * cos) * speed;
  const moving = intent.x !== 0 || intent.z !== 0;

  let { heading, spin = 0 } = s;
  let off = 0;
  if (moving) {
    const way = Math.atan2(wantX, wantZ);
    off = angleDelta(heading, facing ?? way);
    const isBacking = backsUp && Math.abs(off) > 1.9;
    if (isBacking) off = angleDelta(heading, way + Math.PI);
    // Right about, either way round will do: keep to the one already begun.
    else if (Math.abs(off) > 2.8 && off * spin < 0) off -= Math.sign(off) * Math.PI * 2;
    if (facing === undefined) {
      const aligned = Math.min(1, Math.max(0, (Math.cos(off) + 0.1) / 0.9));
      const pace = Math.hypot(wantX, wantZ) * aligned * (isBacking ? -0.75 : 1);
      wantX = Math.sin(heading) * pace;
      wantZ = Math.cos(heading) * pace;
    }
  }
  const wantSpin = Math.min(turn, Math.max(-turn, off * 5.5));
  spin += (wantSpin - spin) * (1 - Math.exp(-TURN_EASE * dt));
  if (!moving && Math.abs(spin) < 0.02) spin = 0;
  heading += spin * dt;

  // Quick to start, slightly softer to stop: responsive without feeling weightless.
  const k = 1 - Math.exp(-(moving ? 11 : 9) * grip * dt);
  let vx = s.vx + (wantX - s.vx) * k;
  let vz = s.vz + (wantZ - s.vz) * k;
  if (!moving && Math.hypot(vx, vz) < 0.03) {
    vx = 0;
    vz = 0;
  }

  const to = { x: s.x + vx * dt, z: s.z + vz * dt };
  const p = typeof ground === "function" ? ground(to, s) : resolveCircle(to, PLAYER_RADIUS, ground);
  // Velocity is what actually happened, so legs don't run on the spot against a wall.
  vx = (p.x - s.x) / dt;
  vz = (p.z - s.z) / dt;
  return { x: p.x, z: p.z, vx, vz, heading, spin };
}
