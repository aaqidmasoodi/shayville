import type { MoveIntent } from "./input";

/** Free flight for looking a world over. Pure, so it can be tested without a browser. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface Flight {
  at: Vec3;
  velocity: Vec3;
}
export interface FlightInput {
  move: MoveIntent;
  /** -1 down, 1 up. */
  climb: number;
  isFast: boolean;
  yaw: number;
  /** Positive looks down. */
  pitch: number;
}

const CRUISE = 45;
const FAST = 220;
/** How quickly you reach speed and stop again, per second. */
const GRIP = 7;
/** Never closer to the ground than this, nor further above it. */
const CLEAR = 1.6;
const CEILING = 900;

export const lookDirection = (yaw: number, pitch: number): Vec3 => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: -Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});

export function stepFlight(
  { at, velocity }: Flight,
  { move, climb, isFast, yaw, pitch }: FlightInput,
  floorAt: (x: number, z: number) => number,
  dt: number,
): Flight {
  const speed = isFast ? FAST : CRUISE;
  const ahead = lookDirection(yaw, pitch);
  const k = 1 - Math.exp(-GRIP * dt);
  const ease = (from: number, to: number) => from + (to * speed - from) * k;
  const v = {
    x: ease(velocity.x, ahead.x * move.z + Math.cos(yaw) * move.x),
    y: ease(velocity.y, ahead.y * move.z + climb),
    z: ease(velocity.z, ahead.z * move.z - Math.sin(yaw) * move.x),
  };
  const x = at.x + v.x * dt;
  const z = at.z + v.z * dt;
  const floor = floorAt(x, z);
  const y = Math.min(floor + CEILING, Math.max(floor + CLEAR, at.y + v.y * dt));
  return { at: { x, y, z }, velocity: v };
}

/** Tells when a key is tapped twice in quick succession. Times are in milliseconds. */
export function createDoubleTap(within = 320) {
  let last = Number.NEGATIVE_INFINITY;
  return (now: number) => {
    const isDouble = now - last <= within;
    // A third tap starts over, rather than counting as another double.
    last = isDouble ? Number.NEGATIVE_INFINITY : now;
    return isDouble;
  };
}
