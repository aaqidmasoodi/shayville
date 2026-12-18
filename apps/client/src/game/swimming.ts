import { type Body, standing } from "./stance";

/** The water at one spot. Pure, like the rest of the rules. */
export interface Waters {
  level: number;
  /** Height of the bed, or of the ground where there's no water. */
  bed: number;
  current: readonly [number, number];
}

/** Treading water, the feet hang this far below the surface. */
export const FLOAT = 1.32;
/** Deeper than this she swims; she stands again once it's a little shallower. */
export const SWIM_DEPTH = 1.2;
const STAND_DEPTH = 1.02;
const BREATH_SECONDS = 30;
const DIVE_SPEED = 1.25;
/** A body rises by itself, slowly. */
const BUOYANCY = 0.4;

export const isDeep = (w: Waters) => w.level - w.bed > SWIM_DEPTH;
/** Her head is under. */
export const isUnder = (b: Body, level: number) => b.stance === "swim" && level - b.y > FLOAT + 0.3;

/** Has she just walked, jumped or fallen into deep water? */
export function enterWater(b: Body, w: Waters): Body {
  const isIn = b.stance !== "swim" && isDeep(w) && w.level - b.y > SWIM_DEPTH;
  return isIn ? { ...b, stance: "swim", isAloft: false, impact: 0 } : b;
}

/**
 * Higher than this above her place in the water, it has dropped away beneath her: over a
 * waterfall. Anything less, as when slipping in off a boat, she is let down gently.
 */
const BRINK = 1.5;

/** One fixed step in deep water. `climb`: 1 up, -1 down, 0 neither. */
export function stepSwim(b: Body, w: Waters, climb: number, dt: number): Body {
  if (w.level - w.bed < STAND_DEPTH) return { ...standing(w.bed), breath: b.breath };
  const top = w.level - FLOAT;
  if (b.y > top + BRINK) return { ...standing(b.y), isAloft: true, breath: b.breath };
  const under = isUnder(b, w.level);
  const breath = Math.min(1, Math.max(0, b.breath + (under ? -dt / BREATH_SECONDS : dt / 4)));
  // Out of breath she makes for the surface, and can't dive again until she has some back.
  const isSpent = breath <= 0 || (b.isSpent && breath < 0.35);
  const way = isSpent ? 1 : climb;
  const wanted = way ? way * DIVE_SPEED : BUOYANCY;
  const rise = b.rise + (wanted - b.rise) * (1 - Math.exp(-3.2 * dt));
  let y = b.y + rise * dt;
  // Coming up stops at the surface; dropping in from above carries on down.
  if (y > top) y = rise > 0 ? Math.max(top, b.y - 1.5 * dt) : y;
  const isStopped = y <= w.bed || (y >= top && rise > 0);
  return {
    ...b,
    stance: "swim",
    isAloft: false,
    impact: 0,
    y: Math.max(y, w.bed),
    rise: isStopped ? 0 : rise,
    breath,
    isSpent,
  };
}
