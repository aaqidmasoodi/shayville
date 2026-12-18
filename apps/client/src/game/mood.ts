/** Everything that changes between day and night, as plain numbers. */
export type Rgb = readonly [number, number, number];

export interface Mood {
  /** Unit vector towards the sun or moon. */
  lightDir: Rgb;
  light: Rgb;
  lightIntensity: number;
  skyFill: Rgb;
  groundFill: Rgb;
  fillIntensity: number;
  zenith: Rgb;
  horizon: Rgb;
  lamps: number;
  stars: number;
  exposure: number;
  bloom: number;
}

type Key = Omit<Mood, "lightDir" | "lightIntensity">;

const DAY: Key = {
  light: [1, 0.86, 0.66],
  skyFill: [0.5, 0.7, 1],
  groundFill: [0.75, 0.58, 0.42],
  fillIntensity: 2.1,
  zenith: [0.1, 0.32, 0.72],
  horizon: [0.86, 0.74, 0.56],
  lamps: 0.12,
  stars: 0,
  exposure: 0.95,
  bloom: 0.35,
};
const DUSK: Key = {
  light: [1, 0.42, 0.18],
  skyFill: [0.5, 0.45, 0.8],
  groundFill: [0.6, 0.3, 0.2],
  fillIntensity: 0.95,
  zenith: [0.08, 0.1, 0.3],
  horizon: [0.95, 0.36, 0.16],
  lamps: 0.75,
  stars: 0.15,
  exposure: 1.05,
  bloom: 0.6,
};
const NIGHT: Key = {
  light: [0.4, 0.62, 1],
  skyFill: [0.2, 0.36, 0.9],
  groundFill: [0.14, 0.13, 0.2],
  fillIntensity: 0.75,
  zenith: [0.006, 0.012, 0.045],
  horizon: [0.035, 0.06, 0.15],
  lamps: 1,
  stars: 1,
  exposure: 1.15,
  bloom: 0.8,
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

function direction(elevationDeg: number, azimuthDeg: number): Rgb {
  const e = (elevationDeg * Math.PI) / 180;
  const a = (azimuthDeg * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
}

/** `night` runs 0 (late afternoon) to 0.5 (dusk) to 1 (moonlit night). */
export function moodAt(night: number): Mood {
  const n = Math.min(1, Math.max(0, night));
  const isSun = n < 0.5;
  const t = isSun ? n * 2 : n * 2 - 1;
  const from = isSun ? DAY : DUSK;
  const to = isSun ? DUSK : NIGHT;
  return {
    // One shadow-casting light plays both parts; it swaps at dusk while its intensity is zero.
    lightDir: isSun ? direction(mix(40, 8, t), 145) : direction(mix(20, 52, t), 35),
    light: mixRgb(isSun ? DAY.light : NIGHT.light, isSun ? DUSK.light : NIGHT.light, t),
    lightIntensity: isSun ? 4.6 * (1 - t * t) : 1.1 * t,
    skyFill: mixRgb(from.skyFill, to.skyFill, t),
    groundFill: mixRgb(from.groundFill, to.groundFill, t),
    fillIntensity: mix(from.fillIntensity, to.fillIntensity, t),
    zenith: mixRgb(from.zenith, to.zenith, t),
    horizon: mixRgb(from.horizon, to.horizon, t),
    lamps: mix(from.lamps, to.lamps, t),
    stars: mix(from.stars, to.stars, t),
    exposure: mix(from.exposure, to.exposure, t),
    bloom: mix(from.bloom, to.bloom, t),
  };
}
