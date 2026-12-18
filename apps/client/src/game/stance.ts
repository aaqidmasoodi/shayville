import { RUN_SPEED, WALK_SPEED } from "./controller";

/** How the player holds herself, and whether she is off the ground. Pure. */
export type Stance = "stand" | "crouch" | "lie" | "sit" | "swim" | "climb" | "row";

export interface Body {
  stance: Stance;
  /** Height of the feet, used while off the ground. */
  y: number;
  rise: number;
  gravity: number;
  isAloft: boolean;
  /** Speed of the last landing, for one step only. */
  impact: number;
  /** Air left, 0 to 1; and whether she has to come up for more. */
  breath: number;
  isSpent: boolean;
}

/** Space each stance needs overhead. */
export const HEADROOM: Record<Stance, number> = {
  stand: 1.75,
  crouch: 1.15,
  lie: 0.6,
  sit: 1.2,
  swim: 1.5,
  climb: 1.5,
  row: 1.1,
};
export const EYE_HEIGHT: Record<Stance, number> = {
  stand: 1.45,
  crouch: 0.95,
  lie: 0.5,
  sit: 1,
  swim: 1.5,
  climb: 1.45,
  row: 1.05,
};
const JUMP_RISE = 4.2;
const JUMP_GRAVITY = 13.5;
/** Dropping from flight, or off a cliff, shouldn't take all day. */
const FALL_GRAVITY = 40;
/** A bigger drop than this is a fall, not a step down. */
const STEP_DOWN = 0.6;

export const standing = (y: number): Body => ({
  stance: "stand",
  y,
  rise: 0,
  gravity: FALL_GRAVITY,
  isAloft: false,
  impact: 0,
  breath: 1,
  isSpent: false,
});

/** Fastest she can turn, in radians a second. */
export function turnOf(stance: Stance, isHurrying: boolean): number {
  if (stance === "lie") return 1.15;
  if (stance === "crouch") return 3;
  if (stance === "swim") return 2.3;
  return isHurrying ? 5 : 4;
}

/** Something else is moving her: a tree she's climbing, or a boat she's in. */
export const isHeld = (s: Stance) => s === "climb" || s === "row";

/** Metres a second at a walk or a hurry. */
export function paceOf(stance: Stance, isHurrying: boolean): number {
  if (stance === "sit" || isHeld(stance)) return 0;
  if (stance === "swim") return isHurrying ? 2.1 : 1.15;
  if (stance === "lie") return isHurrying ? 0.72 : 0.45;
  if (stance === "crouch") return isHurrying ? 1.35 : 0.8;
  return isHurrying ? RUN_SPEED : WALK_SPEED;
}

export type StanceKey = "crouch" | "lie" | "sit" | "up";

/** The stance a key asks for: pressing the same one again gets up. */
export function wantedStance(now: Stance, key: StanceKey): Stance {
  if (key === "up" || now === key) return "stand";
  return key;
}

/** Take a stance if there's room for it, or else the tallest one that fits on the way up. */
export function changeStance(b: Body, to: Stance, hasRoom: (height: number) => boolean): Body {
  if (b.isAloft || b.stance === to || b.stance === "swim" || isHeld(b.stance)) return b;
  if (HEADROOM[to] <= HEADROOM[b.stance] || hasRoom(HEADROOM[to])) return { ...b, stance: to };
  if (to === "stand" && b.stance === "lie" && hasRoom(HEADROOM.crouch))
    return { ...b, stance: "crouch" };
  return b;
}

export const jump = (b: Body): Body =>
  b.isAloft || b.stance !== "stand"
    ? b
    : { ...b, isAloft: true, rise: JUMP_RISE, gravity: JUMP_GRAVITY };

/** Letting go of a tree and springing clear of it. */
export const leap = (b: Body): Body => ({
  ...standing(b.y),
  breath: b.breath,
  isAloft: true,
  rise: 2.4,
  gravity: JUMP_GRAVITY,
});

/** One fixed step up, down or along the ground, `floor` being what's underfoot. */
export function stepBody(b: Body, floor: number, dt: number): Body {
  if (!b.isAloft) {
    const breath = Math.min(1, b.breath + dt / 4);
    if (b.y - floor <= STEP_DOWN) return { ...b, y: floor, impact: 0, breath };
    return { ...b, isAloft: true, rise: 0, gravity: FALL_GRAVITY, impact: 0 };
  }
  const rise = b.rise - b.gravity * dt;
  const y = b.y + ((b.rise + rise) / 2) * dt;
  if (y > floor || rise > 0) return { ...b, y: Math.max(y, floor), rise, impact: 0 };
  return { ...standing(floor), stance: b.stance, impact: -rise };
}
