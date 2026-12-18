import * as THREE from "three";
import { AIR_GLSL, air } from "./atmosphere";

/**
 * Fires: flames, embers and smoke, each drawn in one call for all fires near you, and the
 * light they throw on everything around.
 */
export interface Fire {
  x: number;
  y: number;
  z: number;
  /** Height of the flames in metres. */
  size: number;
  /** Lit only when it is dark. */
  isLamp: boolean;
}
export const MAX_LIGHTS = 8;
const MAX_FIRES = 48;
const LAYERS = 3;
const EMBERS = 14;
const PUFFS = 7;

/** Read by every material that fire can light. */
export const firelight = {
  uFires: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
};
export const FIRELIGHT_GLSL = `
  uniform vec4 uFires[${MAX_LIGHTS}];
  vec3 firelight(vec3 p, vec3 n) {
    if (uFires[0].w <= 0.0) return vec3(0.0); // Nearest first: if it's out, all are.
    float sum = 0.0;
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      vec3 to = uFires[i].xyz - p;
      float d2 = dot(to, to);
      if (uFires[i].w <= 0.0 || d2 > 900.0) continue;
      float d = sqrt(d2);
      // Flames are broad, so light creeps round edges a little.
      float facing = clamp((dot(to / max(d, 0.01), n) + 0.25) / 1.25, 0.0, 1.0);
      float end = 1.0 - d2 / 900.0;
      sum += uFires[i].w * facing * end * end / (1.0 + d2 * 0.28);
    }
    // Nearer is yellower: the light reddens as it thins.
    return sum * mix(vec3(1.0, 0.36, 0.1), vec3(1.0, 0.58, 0.26), clamp(sum * 0.25, 0.0, 1.0));
  }`;

/** Soft noise that repeats, so one small picture serves every flame. */
function cloudTexture() {
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  const layer = (cells: number, seed: number) => {
    const at = (i: number, j: number) => {
      const s = Math.sin((i % cells) * 127.1 + (j % cells) * 311.7 + seed * 74.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    return (u: number, v: number) => {
      const x = u * cells;
      const y = v * cells;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const a = ease(x - i);
      const b = ease(y - j);
      return (
        (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
        (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
      );
    };
  };
  const sets = [1, 2, 3].map((s) => [
    layer(4, s),
    layer(8, s + 5),
    layer(16, s + 9),
    layer(32, s + 13),
  ]);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 4;
      sets.forEach((set, k) => {
        let sum = 0;
        let w = 0.5;
        for (const f of set) {
          sum += f(i / N, j / N) * w;
          w /= 2;
        }
        data[o + k] = (sum / 0.9375) * 255;
      });
      data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function createFires(scene: THREE.Scene) {
  const common = {
    uNoise: { value: cloudTexture() },
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0.18, 0.06) },
    uDaylight: { value: new THREE.Color() },
  };
  const quad = new THREE.PlaneGeometry(1, 1);
  const layer = (copies: number, order: number, material: THREE.ShaderMaterial) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.getIndex());
    g.setAttribute("position", quad.getAttribute("position"));
    const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FIRES * copies * 4), 4);
    const which = new Float32Array(MAX_FIRES * copies * 2);
    for (let i = 0; i < MAX_FIRES * copies; i++) {
      which[i * 2] = i % copies;
      which[i * 2 + 1] = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    }
    at.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("fire", at);
    g.setAttribute("which", new THREE.InstancedBufferAttribute(which, 2));
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return { g, at, copies };
  };
  const glowing = {
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    // Adds its light, but also hides a little of what's behind, as real flame does.
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: common,
  } as const;

  const flames = layer(
    LAYERS,
    31,
    new THREE.ShaderMaterial({
      ...glowing,
      vertexShader: `
        attribute vec4 fire; attribute vec2 which;
        uniform float uTime; uniform vec2 uWind;
        varying vec2 vUv; varying float vSeed; varying float vLayer;
        void main() {
          vUv = vec2(position.x * 2.0, position.y + 0.5);
          vSeed = fract(dot(fire.xz, vec2(0.137, 0.731)) + which.x * 0.37);
          vLayer = which.x;
          float a = which.x * 2.094 + vSeed * 6.0;
          vec3 foot = fire.xyz + vec3(cos(a), 0.0, sin(a)) * fire.w * 0.13;
          vec3 to = cameraPosition - foot;
          vec3 right = normalize(vec3(to.z, 0.0, -to.x));
          // Leaning back as you look from above keeps the flame a body, not a sheet.
          vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), normalize(cross(normalize(to), right)), 0.25));
          float tall = fire.w * (which.x < 0.5 ? 1.0 : 0.74);
          vec3 p = foot + right * position.x * tall * 1.15 + up * (vUv.y - 0.08) * tall * 1.2;
          p.xz += uWind * vUv.y * vUv.y * fire.w * (1.0 + 0.5 * sin(uTime * 1.3 + vSeed * 20.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uNoise; uniform float uTime;
        varying vec2 vUv; varying float vSeed; varying float vLayer;
        void main() {
          float y = vUv.y;
          float t = uTime * (0.95 + vLayer * 0.13) + vSeed * 40.0;
          // Two sheets of noise rising at different speeds bend the flame into tongues.
          vec3 a = texture2D(uNoise, vec2(vUv.x * 0.21 + vSeed, y * 0.30 - t * 0.55)).rgb;
          vec3 b = texture2D(uNoise, vec2(vUv.x * 0.46 - vSeed, y * 0.55 - t * 1.05)).rgb;
          float x = vUv.x + ((a.r - 0.5) * 1.15 + (b.g - 0.5) * 0.55) * smoothstep(0.02, 0.75, y) * 0.95;
          // Round at the foot, drawn to a point at the top.
          float wide = 0.62 * pow(clamp(y * 5.0, 0.0, 1.0), 0.45) * pow(clamp(1.0 - y, 0.0, 1.0), 0.85);
          float body = 1.0 - abs(x) / max(wide, 0.001);
          float licks = (a.g * 0.6 + b.r * 0.55) - 0.55;
          float heat = body * 1.15 + licks * 1.5 * smoothstep(0.05, 0.8, y) - y * 0.38 + 0.12;
          heat = smoothstep(0.0, 1.0, heat) * smoothstep(0.0, 0.07, y) * (1.0 - smoothstep(0.8, 1.0, y)) * step(0.001, wide);
          heat *= 1.0 - smoothstep(0.75, 1.0, abs(vUv.x));
          // Deep red at the skin, orange, then near white where it is hottest.
          vec3 c = mix(vec3(0.5, 0.035, 0.004), vec3(1.0, 0.24, 0.025), smoothstep(0.0, 0.4, heat));
          c = mix(c, vec3(1.0, 0.5, 0.12), smoothstep(0.4, 0.9, heat));
          c = mix(c, vec3(1.0, 0.78, 0.42), smoothstep(0.85, 1.0, heat) * (1.0 - smoothstep(0.1, 0.6, y)));
          float strength = smoothstep(0.02, 0.5, heat);
          // A breath of blue where the gas first catches.
          c += vec3(0.02, 0.06, 0.2) * (1.0 - smoothstep(0.0, 0.16, y)) * heat;
          gl_FragColor = vec4(c * strength * 1.7, strength * 0.6);
        }`,
    }),
  );

  const embers = layer(
    EMBERS,
    32,
    new THREE.ShaderMaterial({
      ...glowing,
      vertexShader: `
        attribute vec4 fire; attribute vec2 which;
        uniform float uTime; uniform vec2 uWind;
        varying vec2 vUv; varying float vLife;
        void main() {
          float s = fract(which.y * 7.13 + which.x * 0.618);
          float life = fract(uTime * (0.22 + 0.2 * s) + s * 9.0);
          vLife = life;
          float rise = fire.w * 2.6 * life * (0.6 + s);
          float a = s * 40.0 + uTime * (s - 0.5) * 3.0;
          vec3 p = fire.xyz + vec3(cos(a), 0.0, sin(a)) * fire.w * (0.12 + 0.35 * life);
          p.y += 0.1 + rise;
          p.xz += uWind * rise * 1.4 + vec2(sin(uTime * 3.0 + s * 50.0), cos(uTime * 2.3 + s * 70.0)) * 0.07 * life;
          vec3 to = normalize(cameraPosition - p);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), to));
          vec3 up = cross(to, right);
          vUv = position.xy * 2.0;
          p += (right * position.x + up * position.y) * 0.045 * (1.0 - life) * min(1.0, fire.w * 1.4);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec2 vUv; varying float vLife;
        void main() {
          float a = (1.0 - smoothstep(0.0, 1.0, length(vUv))) * (1.0 - smoothstep(0.6, 1.0, vLife)) * smoothstep(0.0, 0.05, vLife);
          gl_FragColor = vec4(mix(vec3(5.0, 2.2, 0.6), vec3(2.2, 0.25, 0.03), vLife) * a, a * 0.2);
        }`,
    }),
  );

  const smoke = layer(
    PUFFS,
    30,
    new THREE.ShaderMaterial({
      uniforms: { ...common, ...air.uniforms },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 fire; attribute vec2 which;
        uniform float uTime; uniform vec2 uWind;
        varying vec2 vUv; varying float vLife; varying float vSeed; varying vec3 vAt;
        void main() {
          float life = fract(uTime * 0.075 + which.x / ${PUFFS}.0 + fract(fire.x * 0.37));
          vLife = life;
          vSeed = which.x * 0.31 + fract(fire.z * 0.11);
          float rise = fire.w * (0.9 + 8.0 * life);
          vec3 p = fire.xyz + vec3(0.0, rise, 0.0);
          p.xz += uWind * rise * (0.8 + life * 1.6) + vec2(sin(vSeed * 30.0 + uTime * 0.4), cos(vSeed * 50.0 + uTime * 0.3)) * 0.2 * life * fire.w;
          vec3 to = normalize(cameraPosition - p);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), to));
          vec3 up = cross(to, right);
          float spin = vSeed * 20.0 + life * 1.2;
          vec2 q = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * position.xy;
          vUv = position.xy * 2.0;
          p += (right * q.x + up * q.y) * fire.w * (0.7 + 4.2 * life);
          vAt = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uNoise; uniform vec3 uDaylight;
        varying vec2 vUv; varying float vLife; varying float vSeed; varying vec3 vAt;
        ${AIR_GLSL}
        void main() {
          float n = texture2D(uNoise, vUv * 0.22 + vSeed).g * 0.6 + texture2D(uNoise, vUv * 0.5 - vSeed - vLife * 0.2).r * 0.4;
          float a = 1.0 - smoothstep(0.15, 1.0, length(vUv) + (n - 0.5) * 0.9);
          a *= 1.0 - smoothstep(0.8, 1.0, length(vUv));
          a *= smoothstep(0.0, 0.12, vLife) * pow(1.0 - vLife, 1.6) * 0.2 * smoothstep(0.25, 0.75, n);
          // Lit from below by its own fire at first, then by the sky.
          vec3 c = uDaylight * 0.55 + vec3(0.9, 0.3, 0.08) * 0.5 * pow(1.0 - vLife, 6.0);
          gl_FragColor = vec4(throughAir(c, vAt), a);
        }`,
    }),
  );

  const near: { f: Fire; d: number; power: number }[] = [];
  return {
    update(
      all: Iterable<readonly Fire[]>,
      eye: THREE.Vector3,
      now: number,
      lamps: number,
      sky: THREE.Color,
      rain: number,
    ) {
      common.uTime.value = now;
      common.uDaylight.value.copy(sky);
      near.length = 0;
      const lit = Math.min(1, Math.max(0, (lamps - 0.3) / 0.35));
      for (const list of all)
        for (const f of list) {
          // Rain beats open flames down to a smoulder.
          const power = (f.isLamp ? lit : 1) * (1 - 0.65 * rain);
          const d = Math.hypot(f.x - eye.x, f.z - eye.z);
          if (power > 0 && d < 420) near.push({ f, d, power });
        }
      near.sort((a, b) => a.d - b.d);
      const shown = Math.min(near.length, MAX_FIRES);
      for (const { g, at, copies } of [flames, embers, smoke]) {
        g.instanceCount = shown * copies;
        for (let i = 0; i < shown; i++) {
          const n = near[i];
          if (!n) continue;
          for (let k = 0; k < copies; k++)
            at.setXYZW(i * copies + k, n.f.x, n.f.y, n.f.z, n.f.size * n.power);
        }
        at.needsUpdate = true;
      }
      // Lights fade out towards the first one that doesn't fit, so none switch off in view.
      const edge = near[MAX_LIGHTS]?.d ?? 400;
      firelight.uFires.value.forEach((v, i) => {
        const n = near[i];
        if (!n) {
          v.w = 0;
          return;
        }
        const { f, d, power } = n;
        const s = f.x * 1.7 + f.z;
        const flicker =
          0.86 +
          0.08 * Math.sin(now * 7.3 + s) +
          0.06 * Math.sin(now * 12.7 + s * 2) +
          0.05 * Math.sin(now * 3.1 + s * 3);
        const fade = Math.min(1, Math.max(0, (edge - d) / (edge * 0.3)));
        // By day the sun drowns it.
        const seen = lit;
        v.set(
          f.x + 0.05 * Math.sin(now * 5 + s),
          f.y + f.size * 0.6,
          f.z + 0.05 * Math.cos(now * 6 + s),
          7.5 * Math.sqrt(f.size) * flicker * power * fade * seen,
        );
      });
    },
  };
}
