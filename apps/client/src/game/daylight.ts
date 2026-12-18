import type { Mood, Rgb } from "./mood";

/**
 * The day in Baghdad around the spring equinox, in hours of sun time. Pure numbers: where
 * the sun and moon stand, which photographed skies to blend, and the colour of the light.
 */
export const PRAYERS = [
  { name: "Fajr", hour: 4.9 },
  { name: "Dhuhr", hour: 12.2 },
  { name: "Asr", hour: 15.6 },
  { name: "Maghrib", hour: 18.35 },
  { name: "Isha", hour: 20.2 },
] as const;

export type SkyName =
  "fajr" | "sunrise" | "dhuhr" | "asr" | "golden" | "maghrib" | "isha" | "storm";

export interface Daylight extends Mood {
  /** Two skies and how far the second has taken over. */
  from: SkyName;
  to: SkyName;
  blend: number;
  /** Compass bearing of the sun even below the horizon, for turning the photographs. */
  sunDir: Rgb;
  moonDir: Rgb;
  /** Brightness of the sky itself. */
  skyLevel: number;
  /** How thick the air is, and how much of that is mist lying low. */
  haze: number;
  mist: number;
  /** 0 day, 1 night. */
  night: number;
}

interface Key {
  hour: number;
  sky: SkyName;
  level: number;
  /** Sky light from above and light thrown back by the ground. */
  fill: Rgb;
  ground: Rgb;
  fillIntensity: number;
  haze: number;
  mist: number;
  lamps: number;
  night: number;
  exposure: number;
  bloom: number;
}

const NIGHT: Omit<Key, "hour"> = {
  sky: "isha",
  level: 0.036,
  fill: [0.3, 0.46, 1],
  ground: [0.16, 0.18, 0.3],
  fillIntensity: 0.62,
  haze: 0.8,
  mist: 0.5,
  lamps: 1,
  night: 1,
  exposure: 1.2,
  bloom: 0.75,
};
const KEYS: readonly Key[] = [
  { hour: 4.1, ...NIGHT },
  {
    hour: 4.9,
    sky: "fajr",
    level: 0.24,
    fill: [0.62, 0.58, 1],
    ground: [0.36, 0.28, 0.36],
    fillIntensity: 1.25,
    haze: 1.5,
    mist: 1,
    lamps: 0.9,
    night: 0.45,
    exposure: 1.1,
    bloom: 0.7,
  },
  {
    hour: 6.4,
    sky: "sunrise",
    level: 0.62,
    fill: [0.62, 0.74, 1],
    ground: [0.6, 0.45, 0.36],
    fillIntensity: 1.35,
    haze: 1.5,
    mist: 1,
    lamps: 0.4,
    night: 0,
    exposure: 1.02,
    bloom: 0.5,
  },
  {
    hour: 9,
    sky: "asr",
    level: 0.85,
    fill: [0.56, 0.74, 1],
    ground: [0.74, 0.6, 0.46],
    fillIntensity: 1.9,
    haze: 0.8,
    mist: 0.25,
    lamps: 0.12,
    night: 0,
    exposure: 0.96,
    bloom: 0.35,
  },
  {
    hour: 12.2,
    sky: "dhuhr",
    level: 0.95,
    fill: [0.56, 0.75, 1],
    ground: [0.82, 0.68, 0.52],
    fillIntensity: 2,
    haze: 0.6,
    mist: 0.05,
    lamps: 0.1,
    night: 0,
    exposure: 0.8,
    bloom: 0.32,
  },
  {
    hour: 15.6,
    sky: "asr",
    level: 0.9,
    fill: [0.56, 0.72, 1],
    ground: [0.8, 0.62, 0.45],
    fillIntensity: 1.9,
    haze: 0.75,
    mist: 0.1,
    lamps: 0.12,
    night: 0,
    exposure: 0.95,
    bloom: 0.36,
  },
  {
    hour: 17.3,
    sky: "golden",
    level: 0.5,
    fill: [0.6, 0.68, 1],
    ground: [0.8, 0.52, 0.34],
    fillIntensity: 1.45,
    haze: 1,
    mist: 0.3,
    lamps: 0.35,
    night: 0,
    exposure: 1,
    bloom: 0.5,
  },
  {
    hour: 18.35,
    sky: "maghrib",
    level: 0.42,
    fill: [0.64, 0.56, 0.95],
    ground: [0.52, 0.34, 0.32],
    fillIntensity: 1.3,
    haze: 1.2,
    mist: 0.5,
    lamps: 0.85,
    night: 0.2,
    exposure: 1.06,
    bloom: 0.65,
  },
  {
    hour: 19.2,
    sky: "maghrib",
    level: 0.16,
    fill: [0.46, 0.46, 0.95],
    ground: [0.26, 0.22, 0.32],
    fillIntensity: 0.75,
    haze: 1.1,
    mist: 0.6,
    lamps: 1,
    night: 0.7,
    exposure: 1.14,
    bloom: 0.75,
  },
  { hour: 20.1, ...NIGHT },
];

const RAD = Math.PI / 180;
const LATITUDE = 33.3 * RAD;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp01(v) ** 2 * (3 - 2 * clamp01(v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
export const wrapHour = (hour: number) => ((hour % 24) + 24) % 24;

/** Direction of a body crossing the sky, highest at `noon`. East is +x and north is -z. */
function arc(hour: number, noon: number, declination: number): Rgb {
  const turn = (hour - noon) * 15 * RAD;
  const d = declination * RAD;
  const up = Math.sin(LATITUDE) * Math.sin(d) + Math.cos(LATITUDE) * Math.cos(d) * Math.cos(turn);
  const north =
    Math.cos(LATITUDE) * Math.sin(d) - Math.sin(LATITUDE) * Math.cos(d) * Math.cos(turn);
  return [-Math.cos(d) * Math.sin(turn), up, -north];
}

const LOW_SUN: Rgb = [1, 0.46, 0.2];
const GOLD_SUN: Rgb = [1, 0.7, 0.42];
const HIGH_SUN: Rgb = [1, 0.9, 0.74];
const MOON: Rgb = [0.5, 0.68, 1];

export function daylightAt(time: number): Daylight {
  const hour = wrapHour(time);
  let i = KEYS.findIndex((k) => k.hour > hour);
  if (i < 0) i = 0;
  const b = KEYS[i] as Key;
  const a = KEYS[(i + KEYS.length - 1) % KEYS.length] as Key;
  const span = wrapHour(b.hour - a.hour);
  const t = smooth(wrapHour(hour - a.hour) / span);

  const sunDir = arc(hour, 12, 7);
  // A moon a few days short of full: up from late afternoon until shortly before dawn.
  const moonDir = arc(hour, 22.6, 10);
  const sunUp = Math.asin(sunDir[1]) / RAD;
  const moonUp = Math.asin(moonDir[1]) / RAD;
  const sunLight = 4.5 * smooth((sunUp + 0.5) / 15) ** 0.6;
  const moonLight = 1.25 * smooth((-3 - sunUp) / 6) * smooth((moonUp - 2) / 12);
  const isSun = sunUp > -2;
  const warm = smooth((sunUp - 1) / 14);
  return {
    from: a.sky,
    to: b.sky,
    blend: t,
    sunDir,
    moonDir,
    // One shadow-casting light plays both parts, swapping while neither is shining.
    lightDir: isSun ? [sunDir[0], Math.max(sunDir[1], 0.06), sunDir[2]] : moonDir,
    light: isSun
      ? mixRgb(mixRgb(LOW_SUN, GOLD_SUN, warm), HIGH_SUN, smooth((sunUp - 12) / 28))
      : MOON,
    lightIntensity: isSun ? sunLight : moonLight,
    skyLevel: mix(a.level, b.level, t),
    skyFill: mixRgb(a.fill, b.fill, t),
    groundFill: mixRgb(a.ground, b.ground, t),
    fillIntensity: mix(a.fillIntensity, b.fillIntensity, t),
    haze: mix(a.haze, b.haze, t),
    mist: mix(a.mist, b.mist, t),
    lamps: mix(a.lamps, b.lamps, t),
    night: mix(a.night, b.night, t),
    exposure: mix(a.exposure, b.exposure, t),
    bloom: mix(a.bloom, b.bloom, t),
    stars: mix(a.night, b.night, t),
    // Plain colours for anything that can't sample the photographs.
    zenith: [0, 0, 0],
    horizon: [0, 0, 0],
  };
}

/** The prayer whose time it is now. */
export function prayerAt(time: number) {
  const hour = wrapHour(time);
  // Fajr ends at sunrise; until Dhuhr it is simply morning.
  if (hour >= 6.1 && hour < PRAYERS[1].hour) return undefined;
  return [...PRAYERS].reverse().find((p) => p.hour <= hour) ?? PRAYERS[4];
}
export function nextPrayer(time: number) {
  const hour = wrapHour(time);
  return PRAYERS.find((p) => p.hour > hour + 0.01) ?? PRAYERS[0];
}
