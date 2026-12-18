/** Every kind of ground a world can have. */
export const LANDS = [
  "sea",
  "lake",
  "river",
  "wadi",
  "farmland",
  "palms",
  "marsh",
  "meadow",
  "woodland",
  "grassland",
  "scrub",
  "goldenDunes",
  "redDunes",
  "saltFlat",
  "stoneDesert",
  "lavaField",
  "canyon",
  "oasis",
  "cedar",
  "mountains",
  "peaks",
] as const;
export type Land = (typeof LANDS)[number];

export const isWater = (land: Land) => land === "sea" || land === "lake" || land === "river";

export interface Ground {
  land: Land;
  /** Metres above the sea. Under water, the height of the bed. */
  height: number;
  /** Height of the nearest water's surface; the sea's when no river or lake is near. */
  waterLevel: number;
  /** Metres to the nearest river or lake shore, up to FAR. */
  toWater: number;
  /** Which way a river runs, and how fast: about 0.6 on the plain, 2 and more at a fall. */
  current?: readonly [number, number];
  /** Broken water, 0 to 1: rapids, and the churn below a waterfall. */
  rush?: number;
  /** Metres to one side of the middle of the nearest river. */
  across?: number;
  /** Bare rock, 0 to 1, where a river has cut down through it. */
  rocky?: number;
}
export const FAR = 900;
