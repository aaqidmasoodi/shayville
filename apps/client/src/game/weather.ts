import type { Land } from "../worldgen/land";
import { noise, ramp } from "../worldgen/noise";

/** Everything the sky can do to you, each from 0 to 1. */
export interface Weather {
  /** Cloud covering the sun. */
  storm: number;
  rain: number;
  snow: number;
  dust: number;
  heat: number;
  /** Soaked ground and lying snow: they outlast the shower that brought them. */
  wet: number;
  cover: number;
}
export const WEATHERS = ["natural", "clear", "rain", "snow", "dust", "heat"] as const;
export type WeatherName = (typeof WEATHERS)[number];

const CALM: Weather = { storm: 0, rain: 0, snow: 0, dust: 0, heat: 0, wet: 0, cover: 0 };
const FORCED: Record<Exclude<WeatherName, "natural">, Weather> = {
  clear: CALM,
  rain: { ...CALM, storm: 1, rain: 1, wet: 1 },
  snow: { ...CALM, storm: 0.85, snow: 1, cover: 1 },
  dust: { ...CALM, storm: 0.9, dust: 1 },
  heat: { ...CALM, heat: 1 },
};

const DESERT = new Set<Land>([
  "goldenDunes",
  "redDunes",
  "saltFlat",
  "stoneDesert",
  "lavaField",
  "canyon",
]);
const COLD = new Set<Land>(["cedar", "mountains", "peaks"]);

/** What the weather is heading towards. `hours` counts up from the start of the world. */
export function weatherAt(seed: number, hours: number, land: Land, choice: WeatherName): Weather {
  if (choice !== "natural") return FORCED[choice];
  const hour = hours % 24;
  // Fronts come over every day or so and stay a few hours. A new world's first day is fair.
  const front = ramp(0.24, 0.42, noise(seed + 900, hours / 9, 0)) * ramp(26, 34, hours);
  const isDry = DESERT.has(land);
  const isCold = COLD.has(land);
  const noon = ramp(9, 12.5, hour) * ramp(17, 14.5, hour);
  const heat = isDry ? noon * (1 - front) : 0;
  if (isDry) return { ...CALM, storm: 0.9 * front, dust: front, heat };
  if (isCold)
    return { ...FORCED.snow, storm: 0.85 * front, snow: front, cover: 0.35 + 0.65 * front };
  return { ...CALM, storm: front, rain: ramp(0.35, 0.9, front), wet: front };
}

/** Move the weather towards what it should be. Skies turn in seconds, ground in a minute. */
export function easeWeather(now: Weather, to: Weather, dt: number): Weather {
  const step = (a: number, b: number, seconds: number) => {
    const next = b + (a - b) * Math.exp(-dt / seconds);
    return Math.abs(next - b) < 0.002 ? b : next;
  };
  return {
    storm: step(now.storm, to.storm, 5),
    rain: step(now.rain, to.rain * (now.storm > 0.5 ? 1 : 0), 3),
    snow: step(now.snow, to.snow * (now.storm > 0.4 ? 1 : 0), 3),
    dust: step(now.dust, to.dust, 5),
    heat: step(now.heat, to.heat, 6),
    wet: step(now.wet, to.wet, to.wet > now.wet ? 6 : 25),
    cover: step(now.cover, to.cover, to.cover > now.cover ? 12 : 25),
  };
}
