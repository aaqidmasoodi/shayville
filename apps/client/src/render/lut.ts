import type { Rgb } from "../game/mood";

/**
 * Colour grades, baked into 3D LUTs at load. Written as code so they can be tuned and
 * diffed; a .cube file from Resolve or Photoshop can replace either one later.
 * Input and output are display-referred sRGB, 0..1.
 */
export const LUT_SIZE = 32;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const luma = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const contrast = (v: number, amount: number) => mix(v, v * v * (3 - 2 * v), amount);

function saturate(c: Rgb, s: number): Rgb {
  const l = luma(c);
  return [mix(l, c[0], s), mix(l, c[1], s), mix(l, c[2], s)];
}

/** Honeyed highlights, slightly cool lifted shadows, a little extra punch. */
export function gradeDay(c: Rgb): Rgb {
  const l = luma(c);
  const s = saturate(c, 0.9);
  const shade = (1 - l) ** 3;
  return [
    clamp01(contrast(clamp01(s[0] * 1.03), 0.28) + shade * 0.018),
    clamp01(contrast(clamp01(s[1] * 1.0), 0.28) + shade * 0.02),
    clamp01(contrast(clamp01(s[2] * 0.95), 0.28) + shade * 0.04),
  ];
}

/** Blue, muted darks, while anything lamp-lit keeps its full orange. */
export function gradeNight(c: Rgb): Rgb {
  const warmth = clamp01((c[0] - c[2]) * 3);
  const s = saturate(c, mix(0.8, 0.88, warmth));
  const l = luma(c);
  const shade = (1 - l) ** 3 * (1 - warmth);
  return [
    clamp01(contrast(clamp01(s[0] * mix(0.88, 1.05, warmth)), 0.2) + shade * 0.008),
    clamp01(contrast(clamp01(s[1] * mix(0.97, 0.98, warmth)), 0.2) + shade * 0.016),
    clamp01(contrast(clamp01(s[2] * mix(1.14, 0.95, warmth)), 0.2) + shade * 0.045),
  ];
}

/** RGBA8 voxels, red varying fastest, as WebGL 3D textures expect. */
export function bakeLut(grade: (c: Rgb) => Rgb, size = LUT_SIZE): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size ** 3 * 4);
  const max = size - 1;
  let i = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const out = grade([r / max, g / max, b / max]);
        data[i++] = Math.round(out[0] * 255);
        data[i++] = Math.round(out[1] * 255);
        data[i++] = Math.round(out[2] * 255);
        data[i++] = 255;
      }
    }
  }
  return data;
}
