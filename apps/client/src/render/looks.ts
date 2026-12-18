import type { Rgb } from "../game/mood";
import { gradeDay, gradeNight } from "./lut";

/** One overall theme for the picture: how colours are graded and how hard the light falls. */
export interface Look {
  id: string;
  name: string;
  day: (c: Rgb) => Rgb;
  night: (c: Rgb) => Rgb;
  /** Multipliers on the sun, the light from the sky, the exposure and the glow. */
  sun: number;
  fill: number;
  exposure: number;
  bloom: number;
}

interface Recipe {
  saturation: number;
  /** Holds back only the strongest colours, which are what look painted. */
  tame: number;
  /** Turns bright greens towards dry olive. */
  olive: number;
  contrast: number;
  shadows: Rgb;
  highlights: Rgb;
  /** Darkest and brightest the picture goes. */
  black: number;
  white: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const luma = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

export function gradeWith(r: Recipe) {
  return (c: Rgb): Rgb => {
    const green = Math.max(0, c[1] - Math.max(c[0], c[2])) * r.olive;
    const dry: Rgb = [c[0] + green * 0.75, c[1] - green * 0.2, c[2] - green * 0.1];
    const l = luma(dry);
    const chroma = Math.max(...dry) - Math.min(...dry);
    const s = r.saturation * (1 - r.tame * chroma);
    const out = [0, 1, 2].map((i) => {
      const k = i as 0 | 1 | 2;
      const v = clamp01(mix(l, dry[k], s));
      const curved = mix(v, v * v * (3 - 2 * v), r.contrast);
      const tinted = curved * mix(r.shadows[k], r.highlights[k], l);
      return clamp01(r.black + tinted * (r.white - r.black));
    });
    return [out[0] ?? 0, out[1] ?? 0, out[2] ?? 0];
  };
}

/** The night grade first, so lamplight stays orange, then a gentler dose of the look. */
function nightWith(r: Recipe) {
  const half = (v: number, rest: number) => mix(rest, v, 0.55);
  const tint = (c: Rgb): Rgb => [half(c[0], 1), half(c[1], 1), half(c[2], 1)];
  const grade = gradeWith({
    saturation: half(r.saturation, 1),
    tame: r.tame * 0.4,
    olive: r.olive,
    contrast: r.contrast * 0.4,
    shadows: tint(r.shadows),
    highlights: tint(r.highlights),
    black: r.black * 0.5,
    white: 1,
  });
  return (c: Rgb) => grade(gradeNight(c));
}

const look = (
  id: string,
  name: string,
  light: Pick<Look, "sun" | "fill" | "exposure" | "bloom">,
  recipe: Recipe,
): Look => ({ id, name, ...light, day: gradeWith(recipe), night: nightWith(recipe) });

export const LOOKS: readonly [Look, ...Look[]] = [
  {
    id: "original",
    name: "Original",
    day: gradeDay,
    night: gradeNight,
    sun: 1,
    fill: 1,
    exposure: 1,
    bloom: 1,
  },
  look(
    "natural",
    "Natural camera",
    { sun: 1.08, fill: 0.62, exposure: 1.06, bloom: 0.5 },
    {
      saturation: 0.86,
      tame: 0.4,
      olive: 0.55,
      contrast: 0.3,
      shadows: [0.98, 1, 1.03],
      highlights: [1.03, 0.985, 0.965],
      black: 0.008,
      white: 0.99,
    },
  ),
  look(
    "dust",
    "Dust and linen",
    { sun: 1.02, fill: 0.7, exposure: 1.12, bloom: 0.8 },
    {
      saturation: 0.68,
      tame: 0.45,
      olive: 0.85,
      contrast: 0.16,
      shadows: [1.02, 0.99, 0.95],
      highlights: [1.02, 0.995, 0.93],
      black: 0.04,
      white: 0.965,
    },
  ),
  look(
    "epic",
    "Desert epic",
    { sun: 1.2, fill: 0.6, exposure: 1.06, bloom: 0.9 },
    {
      saturation: 0.9,
      tame: 0.35,
      olive: 0.8,
      contrast: 0.42,
      shadows: [0.86, 1, 1.1],
      highlights: [1.1, 0.965, 0.83],
      black: 0.006,
      white: 1,
    },
  ),
  look(
    "silver",
    "Silver",
    { sun: 1.14, fill: 0.62, exposure: 1.08, bloom: 0.5 },
    {
      saturation: 0.44,
      tame: 0.2,
      olive: 0.6,
      contrast: 0.54,
      shadows: [0.97, 1, 1.04],
      highlights: [1.02, 0.99, 0.965],
      black: 0.004,
      white: 1,
    },
  ),
  look(
    "manuscript",
    "Old manuscript",
    { sun: 1, fill: 0.66, exposure: 1.06, bloom: 0.7 },
    {
      saturation: 0.66,
      tame: 0.3,
      olive: 1.1,
      contrast: 0.26,
      shadows: [1.1, 0.96, 0.8],
      highlights: [1.04, 0.985, 0.82],
      black: 0.024,
      white: 0.96,
    },
  ),
  look(
    "stone",
    "Cool stone",
    { sun: 1.06, fill: 0.6, exposure: 1.06, bloom: 0.5 },
    {
      saturation: 0.72,
      tame: 0.4,
      olive: 0.5,
      contrast: 0.38,
      shadows: [0.9, 0.98, 1.12],
      highlights: [0.99, 0.985, 1.03],
      black: 0.012,
      white: 0.985,
    },
  ),
  look(
    "print",
    "Film print",
    { sun: 1.12, fill: 0.56, exposure: 1.1, bloom: 0.8 },
    {
      saturation: 0.94,
      tame: 0.5,
      olive: 0.7,
      contrast: 0.36,
      shadows: [0.95, 1.01, 0.99],
      highlights: [1.07, 0.975, 0.9],
      black: 0.022,
      white: 0.97,
    },
  ),
];

/** The game's own look; the others can still be tried with a key. */
const THEME = "epic";
export const lookNamed = (id: string | null): Look =>
  LOOKS.find((l) => l.id === (id?.toLowerCase() ?? THEME)) ?? lookNamed(THEME);
