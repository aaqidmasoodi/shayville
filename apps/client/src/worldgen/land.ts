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
  /** Which way a river runs, and how fast, from 0 to 1. */
  current?: readonly [number, number];
}
export const FAR = 900;
