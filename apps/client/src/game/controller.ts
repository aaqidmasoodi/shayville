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

/**
 * Advance the player by one fixed step. `cameraYaw` makes input camera-relative; `facing`
 * keeps her turned one way whichever way she moves, as when pulling something.
 */
export function stepPlayer(
  s: PlayerState,
  intent: MoveIntent,
  speed: number,
  cameraYaw: number,
  ground: readonly Box[] | Settle,
  dt: number,
  facing?: number,
): PlayerState {
  const sin = Math.sin(cameraYaw);
  const cos = Math.cos(cameraYaw);
  const wantX = (intent.x * cos - intent.z * sin) * speed;
  const wantZ = (-intent.x * sin - intent.z * cos) * speed;
  const moving = intent.x !== 0 || intent.z !== 0;

  // Quick to start, slightly softer to stop: responsive without feeling weightless.
  const k = 1 - Math.exp(-(moving ? 11 : 9) * dt);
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

  let heading = s.heading;
  if (moving) {
    const turn = angleDelta(heading, facing ?? Math.atan2(wantX, wantZ));
    heading += turn * (1 - Math.exp(-(facing === undefined ? 10 : 2.2) * dt));
  }
  return { x: p.x, z: p.z, vx, vz, heading };
}
