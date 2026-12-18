import * as THREE from "three";
import type { Daylight, SkyName } from "../game/daylight";
import type { Weather } from "../game/weather";

/**
 * Photographed skies and the air between you and the distance. The haze takes its colour
 * from a blurred copy of the very sky behind it, so far hills melt into it from any side.
 */
/** Where the sun stood in each photograph, as a share of the way round (art/skies.py). */
const SUN_X: Record<SkyName, number> = {
  fajr: 0.6104,
  sunrise: 0.6064,
  dhuhr: 0.5947,
  asr: 0.6006,
  golden: 0.6377,
  maghrib: 0.6006,
  isha: 0,
  storm: 0.4678,
};
/** Photographs hold light up to this many times their average. */
const HEADROOM = 5;

export const air = {
  /** Set before any material is made, by scenes that have real distance in them. */
  isOpen: false,
  uniforms: {
    uAirSky: { value: null as THREE.Texture | null },
    /** The same sky, softened much further, for the colour of haze. */
    uAirHaze: { value: null as THREE.Texture | null },
    /** Haze everywhere, mist lying low, the level it lies at, and where the land ends. */
    uAir: { value: new THREE.Vector4(0.0004, 0, 0, 4900) },
    uAirSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uAirSun: { value: new THREE.Color() },
    /** The nearest water: its level, whether the eye is under it, time, and sun on its bed. */
    uDeep: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** The colour deep water turns everything. */
    uDeepTint: { value: new THREE.Color() },
  },
};
export const addAirUniforms = () => ({ ...air.uniforms });

const SKY_UV = `
  vec2 skyUv(vec3 d) {
    return vec2(atan(d.z, d.x) * 0.15915494, asin(clamp(d.y, 0.0, 1.0)) * 0.63661977);
  }`;
export const AIR_GLSL = `
  uniform sampler2D uAirSky, uAirHaze;
  uniform vec4 uAir;
  uniform vec3 uAirSunDir, uAirSun;
  uniform vec4 uDeep;
  uniform vec3 uDeepTint;
  ${SKY_UV}
  vec3 softSky(vec3 d, float lod) { return textureLod(uAirSky, skyUv(d), lod).rgb; }
  vec3 hazeFrom(vec3 d) { return textureLod(uAirHaze, skyUv(d), 0.0).rgb; }
  vec3 throughAir(vec3 c, vec3 p) {
    vec3 ray = p - cameraPosition;
    float far = length(ray);
    vec3 d = ray / max(far, 0.001);
    if (uDeep.y > 0.5) {
      // Under water: red goes first, then everything fades into the murk.
      float wet = p.y > uDeep.x ? far * clamp((uDeep.x - cameraPosition.y) / max(ray.y, 0.001), 0.0, 1.0) : far;
      vec3 murk = uDeepTint * (0.75 + 0.5 * d.y) * exp(-max(uDeep.x - cameraPosition.y, 0.0) * 0.1);
      return mix(murk, c * exp(-wet * vec3(0.085, 0.022, 0.03)), exp(-wet * 0.105));
    }
    // Mist thins out with height; this is its exact sum along the line of sight.
    const float TALL = 16.0;
    float climb = ray.y / TALL;
    float low = exp(-max(cameraPosition.y - uAir.z, 0.0) / TALL);
    float through = abs(climb) < 0.001 ? 1.0 : (1.0 - exp(-clamp(climb, -20.0, 20.0))) / climb;
    float thick = far * (uAir.x + uAir.y * low * through);
    float veil = 1.0 - exp(-thick);
    veil = max(veil, smoothstep(uAir.w * 0.72, uAir.w, length(ray.xz)));
    d.y = max(d.y, 0.015);
    vec3 glow = uAirSun * pow(max(dot(d, uAirSunDir), 0.0), 10.0);
    return mix(c, hazeFrom(normalize(d)) + glow * veil, veil);
  }`;

/** Make a material's shader look through the air. `position` names its world position. */
export function addAir(shader: THREE.WebGLProgramParametersWithUniforms, position: string) {
  if (!air.isOpen) return;
  Object.assign(shader.uniforms, air.uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${AIR_GLSL}`)
    .replace(
      "#include <fog_fragment>",
      `gl_FragColor.rgb = throughAir(gl_FragColor.rgb, ${position});`,
    );
}

const SKY_GLSL = `
  uniform sampler2D uFrom, uTo, uStorm;
  uniform vec4 uTurn; // From, to, storm; and how far "to" has taken over.
  uniform vec3 uStormTint;
  uniform vec4 uGain; // From, to, storm; and how stormy it is.
  ${SKY_UV}
  vec3 photo(sampler2D sky, vec2 uv, float turn, float lod, float grain) {
    vec3 c = textureLod(sky, vec2(uv.x + turn, max(uv.y, 0.003)), lod).rgb;
    // A whisper of grain, finer than one step of an 8-bit picture, hides its bands.
    c += grain * (1.0 / 255.0);
    return c * c;
  }
  vec3 skyAt(vec3 d, float lod, float grain) {
    vec2 uv = skyUv(d);
    vec3 c = photo(uFrom, uv, uTurn.x, lod, grain) * uGain.x;
    if (uTurn.w > 0.0) c = mix(c, photo(uTo, uv, uTurn.y, lod, grain) * uGain.y, uTurn.w);
    if (uGain.w > 0.0) c = mix(c, photo(uStorm, uv, uTurn.z, lod, grain) * uGain.z * uStormTint, uGain.w);
    // The photographs burn out far around the sun. Held back, the sky there keeps its colour,
    // and so does the haze that borrows from it; the sun itself is drawn on top.
    float bright = max(c.r, max(c.g, c.b));
    float over = max(0.0, bright - 0.55);
    c *= (bright - over + over / (1.0 + over * 1.55)) / max(bright, 0.001);
    return c;
  }`;

export async function createAtmosphere(renderer: THREE.WebGLRenderer) {
  const loader = new THREE.TextureLoader();
  const loading = new Map<SkyName, Promise<THREE.Texture>>();
  const loaded = new Map<SkyName, THREE.Texture>();
  const load = (name: SkyName) => {
    let p = loading.get(name);
    if (!p) {
      p = loader.loadAsync(`/textures/skies/${name}.webp`).then((t) => {
        t.colorSpace = THREE.NoColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        renderer.initTexture(t);
        loaded.set(name, t);
        return t;
      });
      loading.set(name, p);
    }
    return p;
  };

  const shared = {
    uFrom: { value: null as THREE.Texture | null },
    uTo: { value: null as THREE.Texture | null },
    uStorm: { value: null as THREE.Texture | null },
    uTurn: { value: new THREE.Vector4() },
    uGain: { value: new THREE.Vector4() },
    uStormTint: { value: new THREE.Color(1, 1, 1) },
  };
  const uniforms = {
    ...shared,
    uSunDir: { value: new THREE.Vector3() },
    uMoonDir: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Color() },
    uMoon: { value: 0 },
    uTime: { value: 0 },
    uStars: { value: 0 },
    uPole: { value: 0 },
    uVeil: { value: 0 },
    uAirHaze: air.uniforms.uAirHaze,
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          #ifdef USE_REVERSED_DEPTH_BUFFER
            gl_Position = vec4(p.xy, 0.0, p.w);
          #else
            gl_Position = p.xyww;
          #endif
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uSunDir, uMoonDir, uSun;
        uniform float uMoon, uTime, uStars, uPole, uVeil;
        uniform sampler2D uAirHaze;
        ${SKY_GLSL}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float blotch(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
        }
        vec3 hash3(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.xxy + p.yxx) * p.zyx);
        }
        /** Stars, one at most to a cell on the faces of a cube, so each stays whole and still. */
        vec3 stars(vec3 d, float cells, float pixel, float gain) {
          vec3 a = abs(d);
          float top = max(a.x, max(a.y, a.z));
          vec3 on = d / top;
          float face = a.x == top ? 0.0 : a.y == top ? 1.0 : 2.0;
          vec2 uv = (face < 0.5 ? on.yz : face < 1.5 ? on.xz : on.xy) * cells;
          face = face * 2.0 + step(0.0, dot(on, vec3(face < 0.5, face > 0.5 && face < 1.5, face > 1.5)));
          vec2 cell = floor(uv);
          vec3 h = hash3(vec3(cell + 91.0, face * 17.0 + cells));
          vec2 at = (cell + 0.25 + 0.5 * h.xy) / cells;
          vec3 star = face < 2.0 ? vec3(sign(on.x), at) : face < 4.0 ? vec3(at.x, sign(on.y), at.y) : vec3(at, sign(on.z));
          vec3 k = hash3(vec3(cell - 37.0, face * 5.0 + cells));
          float bright = 0.035 * step(0.45, k.x) + pow(k.x, 14.0);
          float away = length(d - normalize(star)) / pixel;
          float size = 0.62 + 0.6 * bright;
          float spot = exp(-away * away / (size * size));
          float twinkle = 1.0 + 0.16 * sin(uTime * (1.5 + 3.0 * k.y) + k.z * 60.0) * step(0.25, bright);
          vec3 tone = mix(vec3(1.0, 0.8, 0.6), vec3(0.72, 0.84, 1.0), smoothstep(0.05, 0.5, k.y));
          return tone * spot * bright * twinkle * gain;
        }
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyAt(vec3(d.x, max(d.y, 0.0), d.z), 0.0, hash(gl_FragCoord.xy) - 0.5);
          float clear = 1.0 - uGain.w;
          float pixel = max(length(fwidth(d)) * 0.72, 0.0004);
          if (uStars > 0.01 && d.y > 0.0) {
            // The heavens turn about the north star, a third of the way up the sky at Baghdad.
            vec3 pole = vec3(0.0, 0.5505, -0.8348);
            vec3 q = d * cos(uPole) + cross(pole, d) * sin(uPole) + pole * dot(pole, d) * (1.0 - cos(uPole));
            float thick = smoothstep(0.015, 0.3, d.y);
            c += (stars(q, 42.0, pixel, 1.15) + stars(q.zxy, 90.0, pixel, 0.5)) * thick * uStars;
          }
          float toSun = dot(d, uSunDir);
          // The disc is drawn a little large, as the eye remembers it.
          c += uSun * smoothstep(0.99988, 0.99993, toSun) * 26.0 * clear;
          c += uSun * (pow(max(toSun, 0.0), 900.0) * 1.6 + pow(max(toSun, 0.0), 90.0) * 0.16) * clear;
          float toMoon = dot(d, uMoonDir);
          const float SIZE = 0.0145;
          vec3 side = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
          vec3 top = cross(side, uMoonDir);
          vec2 q = vec2(dot(d, side), dot(d, top)) / SIZE;
          float r2 = dot(q, q);
          if (toMoon > 0.9 && r2 < 1.0) {
            // Lit as the ball it is, from wherever the sun has gone.
            vec3 n = normalize(side * q.x + top * q.y - uMoonDir * sqrt(1.0 - r2));
            float lit = smoothstep(-0.02, 0.35, dot(n, uSunDir));
            float seas = blotch(q * 2.2 + 3.0) * 0.6 + blotch(q * 5.0) * 0.4;
            vec3 face = vec3(1.0, 0.96, 0.88) * mix(0.55, 1.0, smoothstep(0.35, 0.65, seas));
            c = mix(c, face * (lit * 1.9 + 0.015), smoothstep(1.0, 0.94, r2) * uMoon * clear);
          }
          c += vec3(0.5, 0.65, 1.0) * (pow(max(toMoon, 0.0), 260.0) * 0.1 + pow(max(toMoon, 0.0), 30.0) * 0.02) * uMoon * clear;
          // Thick weather swallows the sky too, from the horizon up.
          if (uVeil > 0.0) {
            vec3 low = textureLod(uAirHaze, skyUv(vec3(d.x, max(d.y, 0.015), d.z)), 0.0).rgb;
            c = mix(c, low, 1.0 - exp(-uVeil / max(d.y, 0.02)));
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 10; // After opaque things, so hidden sky costs nothing.

  // The blurred copy, kept as a small panorama of the half above the horizon.
  const soft = new THREE.WebGLRenderTarget(256, 64, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
  });
  const copy = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: shared,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vUv;
        ${SKY_GLSL}
        void main() {
          float a = vUv.x * 6.2831853, e = vUv.y * 1.5707963;
          gl_FragColor = vec4(skyAt(vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e)), 4.0, 0.0), 1.0);
        }`,
    }),
  );
  copy.frustumCulled = false;
  const copyScene = new THREE.Scene();
  copyScene.add(copy);
  const copyCamera = new THREE.OrthographicCamera();
  air.uniforms.uAirSky.value = soft.texture;
  const haze = new THREE.WebGLRenderTarget(256, 64, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    wrapS: THREE.RepeatWrapping,
  });
  const soften = new THREE.ShaderMaterial({
    uniforms: { uSoft: { value: soft.texture } },
    depthTest: false,
    depthWrite: false,
    vertexShader: copy.material.vertexShader,
    // Blurred at full size: stretching a tiny picture instead would show as bands in fog.
    fragmentShader: `varying vec2 vUv; uniform sampler2D uSoft;
      void main() {
        vec3 sum = vec3(0.0); float all = 0.0;
        for (int x = -4; x <= 4; x++) for (int y = -2; y <= 2; y++) {
          float w = exp(-float(x * x) * 0.11 - float(y * y) * 0.35);
          vec2 at = vUv + vec2(float(x) * 3.0 / 256.0, float(y) * 1.6 / 64.0);
          sum += textureLod(uSoft, vec2(at.x, abs(at.y)), 1.5).rgb * w;
          all += w;
        }
        gl_FragColor = vec4(sum / all, 1.0);
      }`,
  });
  const sharpen = copy.material;
  air.uniforms.uAirHaze.value = haze.texture;

  const bearing = ([x, , z]: Daylight["sunDir"]) => Math.atan2(z, x) / (2 * Math.PI);
  let floor = 0;
  return {
    dome,
    /** Have these on hand before they're needed. */
    preload: (d: Daylight, now: Weather) =>
      Promise.all([load(d.from), load(d.to), now.storm > 0 && load("storm")]),
    apply(d: Daylight, now: Weather, time: number, hour: number, groundHeight: number) {
      const { storm } = now;
      const turn = (s: SkyName) => (s === "isha" ? -hour / 24 : SUN_X[s] - bearing(d.sunDir));
      const b = loaded.get(d.to);
      const a = loaded.get(d.from) ?? b ?? shared.uFrom.value;
      void load(d.from);
      void load(d.to);
      if (storm > 0) void load("storm");
      const gale = loaded.get("storm");
      shared.uFrom.value = a;
      shared.uTo.value = b ?? a;
      shared.uStorm.value = gale ?? a;
      // A day's worth of cloud movement, slow enough to notice only if you stop and watch.
      const drift = time * 0.00006;
      const blend = b ? d.blend : 0;
      shared.uTurn.value.set(turn(d.from) + drift, turn(d.to) + drift, drift * 3, blend);
      shared.uGain.value.set(
        d.skyLevel * HEADROOM,
        d.skyLevel * HEADROOM,
        d.skyLevel * 2.6,
        gale ? storm : 0,
      );
      // Rain clouds are slate; blown sand turns the whole sky the colour of the desert.
      shared.uStormTint.value.setRGB(
        0.82 + 0.5 * now.dust,
        0.9 - 0.02 * now.dust,
        1 - 0.5 * now.dust,
      );
      uniforms.uSunDir.value.set(...d.sunDir);
      uniforms.uMoonDir.value.set(...d.moonDir);
      const isUp = Math.min(1, Math.max(0, (d.sunDir[1] + 0.03) * 25));
      uniforms.uSun.value.setRGB(...d.light).multiplyScalar(isUp);
      uniforms.uMoon.value = Math.min(1, Math.max(0, (d.moonDir[1] + 0.02) * 12)) * d.night;
      uniforms.uTime.value = time;
      uniforms.uStars.value = d.night * (1 - storm);
      uniforms.uVeil.value = Math.max(0, air.uniforms.uAir.value.x - 0.0012) * 110;
      uniforms.uPole.value = (hour / 24) * Math.PI * 2;

      floor += (groundHeight - floor) * (time === 0 ? 1 : 0.01);
      air.uniforms.uAir.value.set(
        0.00028 * d.haze * (1 + now.storm * 2.5 + now.rain * 5 + now.snow * 9 + now.dust * 24),
        0.0017 * d.mist * (1 - storm * 0.5),
        floor - 4,
        4900,
      );
      air.uniforms.uAirSunDir.value.set(...d.sunDir);
      air.uniforms.uAirSun.value
        .setRGB(...d.light)
        .multiplyScalar(0.22 * isUp * d.skyLevel * (1 - storm));
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(soft);
      renderer.render(copyScene, copyCamera);
      copy.material = soften;
      renderer.setRenderTarget(haze);
      renderer.render(copyScene, copyCamera);
      copy.material = sharpen;
      renderer.setRenderTarget(target);
    },
  };
}
export type Atmosphere = Awaited<ReturnType<typeof createAtmosphere>>;
