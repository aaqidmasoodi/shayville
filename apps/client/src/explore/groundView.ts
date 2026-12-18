import * as THREE from "three";
import { AIR_GLSL, addAir, air } from "../render/atmosphere";
import { FIRELIGHT_GLSL, firelight } from "../render/fire";
import { createMist } from "../render/mist";
import { addFirelight, surface } from "../render/surface";
import { addWeather, WEATHER_GLSL, weather } from "../render/weather";
import type { Grower } from "./grower";
import { CELLS, type GroundTile, LEAF } from "./tiles";

/**
 * The ground, fine near the player and coarser with distance. Each square either draws
 * itself or hands over to four smaller ones. Points slide between levels as you move, so
 * the change can't be seen.
 */
const LEVELS = 6;
/** A level covers this many of its own squares round the player. */
const SPREAD = 2.5;
const rangeOf = (level: number) => LEAF * 2 ** level * SPREAD;
export const VIEW = rangeOf(LEVELS - 1);
const KEEP_FRAMES = 600;
const LOW = 35;

export interface WaterUniforms {
  uSun: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uFill: { value: THREE.Color };
  uRings: { value: THREE.Vector4[] };
  uHulls: { value: THREE.Vector4[] };
  uHullSizes: { value: THREE.Vector3[] };
  uHullCount: { value: number };
}

async function loadGround(renderer: THREE.WebGLRenderer) {
  const image = await new THREE.ImageLoader().loadAsync("/textures/ground.webp");
  const size = image.width;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = image.height;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("2D canvas is not available");
  c.drawImage(image, 0, 0);
  const layers = image.height / size;
  const data = new Uint8Array(size * size * 4 * layers);
  // Images are stored from the top down and the first layer is at the bottom.
  for (let k = 0; k < layers; k++)
    data.set(c.getImageData(0, (layers - 1 - k) * size, size, size).data, k * size * size * 4);
  const texture = new THREE.DataArrayTexture(data, size, size, layers);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;
  return texture;
}

/** Shared by every square: a grid, with a skirt round the edge. */
function gridIndex() {
  const N = CELLS + 1;
  const index: number[] = [];
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const o = j * N + i;
      index.push(o, o + N, o + N + 1, o, o + N + 1, o + 1);
    }
  for (let side = 0; side < 4; side++)
    for (let k = 0; k < CELLS; k++) {
      const edge = (q: number) =>
        side === 0 ? q : side === 1 ? (N - 1) * N + q : side === 2 ? q * N : q * N + N - 1;
      const a = edge(k);
      const b = edge(k + 1);
      const c = N * N + side * N + k;
      if (side === 0 || side === 3) index.push(a, b, c, b, c + 1, c);
      else index.push(a, c, b, b, c, c + 1);
    }
  return new THREE.BufferAttribute(new Uint16Array(index), 1);
}

function groundMaterial(level: number, texture: THREE.Texture) {
  const material = new THREE.MeshLambertMaterial({ shadowSide: THREE.FrontSide });
  const end = rangeOf(level);
  material.customProgramCacheKey = () => "ground";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uEye: surface.uEye,
      uTime: surface.uTime,
      uGround: { value: texture },
      uMorph: { value: new THREE.Vector2(end * 0.68, end * 0.98) },
    });
    addAir(shader, "vGroundPos");
    addFirelight(shader, "vGroundPos", "normalize(vGroundNormal)");
    addWeather(shader, "vGroundPos", "vGroundNormal", "#include <normal_fragment_begin>");
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float morphY;
        attribute vec3 morphNormal;
        attribute vec3 tint;
        attribute vec3 morphTint;
        attribute vec4 mixture;
        uniform vec3 uEye;
        uniform vec2 uMorph;
        varying vec3 vTint;
        varying vec4 vMixture;
        varying vec3 vGroundPos;
        varying vec3 vGroundNormal;`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `vec2 fromEye = (modelMatrix * vec4(position, 1.0)).xz - uEye.xz;
        float slide = clamp((length(vec3(fromEye, uEye.y)) - uMorph.x) / (uMorph.y - uMorph.x), 0.0, 1.0);
        vec3 objectNormal = normalize(mix(normal, morphNormal, slide));
        vTint = mix(tint, morphTint, slide);
        vMixture = mixture;
        vGroundNormal = objectNormal;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3(position.x, mix(position.y, morphY, slide), position.z);
        vGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform highp sampler2DArray uGround;
        uniform float uTime;
        varying vec3 vTint;
        varying vec4 vMixture;
        varying vec3 vGroundPos;
        varying vec3 vGroundNormal;
        vec3 groundBump = vec3(0.0);`,
      )
      .replace(
        "#include <color_fragment>",
        `{
          vec3 p = vGroundPos;
          vec3 dx = dFdx(p);
          vec3 dy = dFdy(p);
          vec3 n = abs(vGroundNormal);
          vec4 w = vMixture / max(0.001, vMixture.x + vMixture.y + vMixture.z + vMixture.w);
          vec3 flatLayers = vec3(0.0);
          // Explicit gradients, because these reads are skipped where a material is absent.
          if (w.x > 0.02) flatLayers += w.x * textureGrad(uGround, vec3(p.xz / 3.1, 0.0), dx.xz / 3.1, dy.xz / 3.1).rgb;
          if (w.y > 0.02) flatLayers += w.y * textureGrad(uGround, vec3(p.xz / 2.7, 1.0), dx.xz / 2.7, dy.xz / 2.7).rgb;
          if (w.w > 0.02) flatLayers += w.w * textureGrad(uGround, vec3(p.xz / 2.9, 3.0), dx.xz / 2.9, dy.xz / 2.9).rgb;
          if (w.z > 0.02) {
            // Cliffs take the rock from the side, so it doesn't stretch down them.
            vec3 r = p / 5.3;
            vec3 rx = dx / 5.3;
            vec3 ry = dy / 5.3;
            vec3 rock = n.y > 0.72 ? textureGrad(uGround, vec3(r.xz, 2.0), rx.xz, ry.xz).rgb
              : n.x > n.z ? textureGrad(uGround, vec3(r.zy, 2.0), rx.zy, ry.zy).rgb
              : textureGrad(uGround, vec3(r.xy, 2.0), rx.xy, ry.xy).rgb;
            // A second, broader read hides the repeat on big faces.
            rock.b *= 0.45 + 1.1 * (n.y > 0.72 ? textureGrad(uGround, vec3(r.xz / 7.0, 2.0), rx.xz / 7.0, ry.xz / 7.0).b
              : n.x > n.z ? textureGrad(uGround, vec3(r.zy / 7.0, 2.0), rx.zy / 7.0, ry.zy / 7.0).b : textureGrad(uGround, vec3(r.xy / 7.0, 2.0), rx.xy / 7.0, ry.xy / 7.0).b);
            flatLayers += w.z * rock;
          }
          float seen = max(0.001, dot(w, step(vec4(0.02), w)));
          flatLayers /= seen;
          diffuseColor.rgb = vTint * vTint * mix(1.0, flatLayers.b * 2.0, 0.85);
          groundBump = vec3(flatLayers.r * 2.0 - 1.0, 0.0, flatLayers.g * 2.0 - 1.0);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        "normal = normalize(normal + (viewMatrix * vec4(groundBump * 0.8, 0.0)).xyz);",
      )
      .replace(
        "#include <opaque_fragment>",
        `{
          vec3 ray = vGroundPos - cameraPosition;
          float far = length(ray);
          ray /= far;
          float level = smoothstep(0.975, 0.995, vGroundNormal.y);
          float sunk = uDeep.x - vGroundPos.y;
          if (uDeep.w > 0.01 && sunk > 0.0 && far < 45.0) {
            // Ripples above gather the sun into a moving net of light on the bed.
            vec2 q = mod(vGroundPos.xz * 2.6, 6.2831853) - 250.0;
            vec2 i = q;
            float net = 1.0;
            for (int k = 0; k < 4; k++) {
              float t = uDeep.z * 0.9 * (1.0 - 3.5 / float(k + 1));
              i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
              net += 1.0 / length(vec2(q.x / (sin(i.x + t) / 0.005), q.y / (cos(i.y + t) / 0.005)));
            }
            net = 1.17 - pow(net / 4.0, 1.4);
            net = pow(abs(net), 8.0);
            float show = smoothstep(0.02, 0.3, sunk) * exp(-sunk * 0.35) * smoothstep(45.0, 25.0, far);
            outgoingLight *= 1.0 + min(net, 1.6) * 1.1 * uDeep.w * show;
          }
          if (uWeather.y > 0.01) {
            // Rain gathers in the hollows, and the sky looks back up out of them.
            float hollow = blots(vGroundPos.xz * 0.23) * 0.7 + blots(vGroundPos.xz * 0.9) * 0.3 - groundBump.x * 0.05;
            float pool = level * smoothstep(0.63, 0.69, hollow) * uWeather.y;
            vec2 rings = far < 30.0 ? dropRings(vGroundPos.xz, uTime) * 0.5 * smoothstep(30.0, 15.0, far) : vec2(0.0);
            vec3 n = normalize(vec3(-rings.x, 1.0, -rings.y));
            vec3 up = reflect(ray, n);
            up.y = abs(up.y) + 0.02;
            float mirror = 0.04 + 0.9 * pow(1.0 - max(dot(-ray, n), 0.0), 4.0);
            outgoingLight = mix(outgoingLight * mix(1.0, 0.75, pool), softSky(normalize(up), 0.0), mirror * mix(0.1 * level, 1.0, pool));
          }
          if (uWeather.w > 0.01) {
            // Mirage: over hot level ground, distant light bends up before it lands, and
            // the sky lies on the desert like water.
            float wobble = (blots(vec2(atan(ray.x, ray.z) * 90.0, uTime * 0.5)) - 0.5) * 0.007;
            float low = -ray.y + wobble;
            float pool = uWeather.w * smoothstep(0.9975, 0.9995, vGroundNormal.y) * smoothstep(0.026, 0.013, low) * smoothstep(60.0, 130.0, far);
            vec3 sky = softSky(normalize(vec3(ray.x, 0.03 + abs(low) * 3.0, ray.z)), 1.0);
            outgoingLight = mix(outgoingLight, sky, pool * 0.85);
          }
        }
        #include <opaque_fragment>`,
      );
  };
  return material;
}

/** Where the player has stirred the water: x, z, when, and how hard. */
const RINGS = 8;
/** Things that sit in the water, nearest first, so it can lap round them. */
const HULLS = 8;
export interface Hull {
  /** The line down its middle. */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius: number;
  /** How much it disturbs the water, 0 to 1. */
  stir: number;
  /** Open inside, so the water mustn't show there. */
  isHollow: boolean;
}

/** Small waves from many directions, as slopes, repeating every few metres. */
function waveTexture() {
  const N = 256;
  const slopes = new Float32Array(N * N * 2);
  const heights = new Float32Array(N * N);
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // Waves repeat exactly across the picture, so one row of angles serves them all.
  const sine = Float32Array.from({ length: N }, (_, i) => Math.sin((i / N) * Math.PI * 2));
  for (let n = 0; n < 46; n++) {
    const a = next() * Math.PI * 2;
    const k = 2 + next() ** 1.6 * 24;
    const kx = Math.round(Math.cos(a) * k);
    const ky = Math.round(Math.sin(a) * k);
    const tall = 1 / (kx * kx + ky * ky || 1) ** 0.62;
    const phase = Math.floor(next() * N);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const p = kx * i + ky * j + phase;
        const o = j * N + i;
        const c = (sine[(p + N / 4) & (N - 1)] ?? 0) * tall;
        slopes[o * 2] = (slopes[o * 2] ?? 0) + kx * c;
        slopes[o * 2 + 1] = (slopes[o * 2 + 1] ?? 0) + ky * c;
        heights[o] = (heights[o] ?? 0) + (sine[p & (N - 1)] ?? 0) * tall;
      }
  }
  // Scale to the range a byte can hold, whatever the waves add up to.
  const spread = (list: Float32Array) =>
    Math.sqrt(list.reduce((sum, v) => sum + v * v, 0) / list.length) * 3;
  const steep = spread(slopes);
  const high = spread(heights);
  const byte = (v: number) => Math.min(255, Math.max(0, 128 + v * 127));
  const data = new Uint8Array(N * N * 4);
  for (let o = 0; o < N * N; o++) {
    data[o * 4] = byte((slopes[o * 2] ?? 0) / steep);
    data[o * 4 + 1] = byte((slopes[o * 2 + 1] ?? 0) / steep);
    data[o * 4 + 2] = byte((heights[o] ?? 0) / high);
    data[o * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function waterMaterial() {
  const uniforms: WaterUniforms = {
    uSun: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3() },
    uFill: { value: new THREE.Color() },
    uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uHulls: { value: Array.from({ length: HULLS }, () => new THREE.Vector4()) },
    uHullSizes: { value: Array.from({ length: HULLS }, () => new THREE.Vector3()) },
    uHullCount: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      ...air.uniforms,
      ...firelight,
      ...weather,
      uTime: surface.uTime,
      uWaves: { value: waveTexture() },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute float depth;
      attribute vec2 current;
      attribute vec3 rush;
      varying vec3 vRush;
      varying float vDepth;
      varying vec2 vCurrent;
      varying vec3 vPos;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        vPos = p.xyz;
        vDepth = depth;
        vCurrent = current;
        vRush = rush;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      uniform vec3 uSun, uSunDir, uFill;
      uniform sampler2D uWaves;
      uniform float uTime;
      uniform vec4 uRings[${RINGS}];
      uniform vec4 uHulls[${HULLS}];
      uniform vec3 uHullSizes[${HULLS}];
      uniform int uHullCount;
      ${AIR_GLSL}
      ${FIRELIGHT_GLSL}
      ${WEATHER_GLSL}
      varying float vDepth;
      varying vec2 vCurrent;
      varying vec3 vRush;
      varying vec3 vPos;
      /** Waves carried by the current. Two copies take turns, so neither ever stretches. */
      vec3 carried(vec2 p, vec2 flow, float size, float speed) {
        float t = uTime * 0.16;
        float a = fract(t), b = fract(t + 0.5);
        vec3 one = texture2D(uWaves, (p - flow * a * speed) / size).rgb;
        vec3 two = texture2D(uWaves, (p - flow * b * speed) / size + 0.37).rgb;
        return mix(one, two, abs(1.0 - 2.0 * a)) - 0.5;
      }
      /** Broad curtains, threads and droplets of a fall, at a place across it and down it. */
      vec3 threads(float across, float down) {
        return vec3(
          texture2D(uWaves, vec2(across / 9.0, down / 34.0)).b,
          texture2D(uWaves, vec2(across / 2.6 + 0.3, down / 19.0)).b,
          texture2D(uWaves, vec2(across / 0.9, down / 9.0)).b);
      }
      void main() {
        vec2 p = vPos.xz;
        float far = distance(cameraPosition, vPos);
        // Faster in the deep middle than along the bank.
        vec2 flow = vCurrent * (0.35 + 0.65 * smoothstep(0.0, 2.5, vDepth)) + vec2(0.05, 0.03);
        vec3 broad = carried(p, flow, 11.0, 7.0);
        vec3 mid = carried(p + 3.1, flow, 4.3, 6.0);
        vec3 fine = carried(p - 1.7, flow, 1.5, 4.5);
        float calm = 1.0 / (1.0 + far * 0.012);
        float shallow = smoothstep(0.0, 0.7, vDepth);
        float broken = clamp(vRush.x, 0.0, 1.0);
        float falling = smoothstep(0.35, 0.95, vRush.y);
        vec2 slope = (1.0 + 1.6 * broken) * (broad.xy * 0.34 + mid.xy * 0.3 * calm + fine.xy * 0.24 * calm * calm) * (0.35 + 0.65 * shallow);
        float stirred = 0.0;
        for (int i = 0; i < ${RINGS}; i++) {
          vec2 to = p - uRings[i].xy;
          float age = uTime - uRings[i].z;
          if (age > 3.5 || age < 0.0) continue;
          float d = length(to);
          float crest = d - 0.15 - age * 1.15;
          float w = uRings[i].w * exp(-crest * crest * 14.0) * (1.0 - age / 3.5) / (1.0 + d * 0.5);
          slope += to / max(d, 0.05) * sin(crest * 15.0) * w * 0.6;
          stirred += w * (1.0 - smoothstep(0.0, 1.0, age));
        }
        float lapping = 0.0, under = 0.0;
        if (far < 70.0) for (int i = 0; i < ${HULLS}; i++) {
          if (i >= uHullCount) break;
          vec2 a = uHulls[i].xy, along = uHulls[i].zw - a;
          vec2 to = p - a - along * clamp(dot(p - a, along) / max(dot(along, along), 0.0001), 0.0, 1.0);
          float d = length(to);
          float e = d - uHullSizes[i].x;
          if (uHullSizes[i].z > 0.5 && e < -0.1) discard;
          if (e > 2.5) continue;
          e = max(e, 0.0);
          float stir = uHullSizes[i].y;
          slope += to / max(d, 0.05) * sin(e * 13.0 - uTime * 3.4) * exp(-e * 2.4) * (0.1 + 0.3 * stir);
          // Water piles up where the current meets it and trails off behind.
          float behind = 1.0 + 0.8 * dot(to / max(d, 0.05), vCurrent);
          lapping += (1.0 - smoothstep(0.0, (0.07 + 0.22 * stir) * max(behind, 0.2), e)) * (0.45 + 0.55 * stir);
          under += exp(-e * 4.5);
        }
        if (uWeather.x > 0.01 && far < 50.0) slope += dropRings(p, uTime) * 0.45 * (1.0 - smoothstep(25.0, 50.0, far));
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 view = (cameraPosition - vPos) / far;
        if (uDeep.y > 0.5) {
          // From below: the whole sky squeezed into a round window overhead, murk beyond it.
          vec3 up = refract(-view, -n, 1.33);
          float open = step(0.001, dot(up, up));
          float clear = open * smoothstep(0.0, 0.35, dot(up, n));
          up = normalize(vec3(up.x, max(up.y, 0.05), up.z));
          vec3 above = softSky(up, 0.0) * 0.85 + uSun * pow(max(dot(up, uSunDir), 0.0), 220.0) * 2.0;
          vec3 c = mix(uDeepTint * (1.0 + 2.0 * broad.z), above, clear);
          c += uDeepTint * stirred * 2.0;
          gl_FragColor = vec4(throughAir(c, vPos), 1.0);
          return;
        }
        float facing = max(dot(view, n), 0.02);
        float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
        vec3 bounce = reflect(-view, n);
        bounce.y = abs(bounce.y) + 0.01;
        vec3 sky = softSky(normalize(bounce), far > 300.0 ? 1.0 : 0.0);
        // Low reflections would catch the far bank rather than open sky.
        sky *= mix(0.62, 1.0, smoothstep(0.0, 0.16, bounce.y));
        vec3 light = uSun * max(uSunDir.y, 0.0) * 0.32 + uFill;
        // Silt: green-gold where sun reaches the bed, deep teal over depth.
        vec3 body = mix(vec3(0.15, 0.19, 0.11), vec3(0.012, 0.066, 0.075), smoothstep(0.2, 3.2, vDepth));
        body += vec3(0.03, 0.05, 0.03) * max(0.0, broad.z + mid.z);
        // A hull shades the water beside it and blocks some of the sky.
        under = min(under, 1.0);
        vec3 c = mix(body * light * (1.0 - 0.45 * under), sky * (1.0 - 0.5 * under), mirror);
        float glint = max(dot(bounce, uSunDir), 0.0);
        c += uSun * (pow(glint, 900.0) * 2.4 + pow(glint, 160.0) * 0.05);
        c += firelight(vPos + vec3(0.0, 0.1, 0.0), n) * (0.05 + mirror * 0.5);
        // Foam: a broken line that breathes at the bank, flecks riding the current.
        float lap = 0.16 + 0.07 * sin(uTime * 0.9 + p.x * 0.35 + p.y * 0.21) + 0.22 * (mid.z + broad.z);
        vec3 tiny = carried(p + 5.3, flow, 0.62, 2.0);
        float lace = smoothstep(-0.02, 0.3, fine.z * 0.7 + tiny.z * 0.9 + mid.z * 0.3);
        float foam = (1.0 - smoothstep(lap * 0.35, max(lap, 0.01), vDepth)) * lace * 0.5;
        foam += smoothstep(0.3, 0.46, mid.z + fine.z * 0.6) * 0.16 * length(vCurrent) * calm;
        foam = clamp(foam + stirred * 0.5 * lace + min(lapping, 1.0) * (0.25 + 0.75 * lace), 0.0, 0.85);
        c = mix(c, light * 0.62, foam);
        if (broken > 0.01) {
          // White water: torn foam riding the current, boiling where a fall comes down.
          vec2 boil = vec2(sin(p.y * 0.9 + uTime * 1.7), cos(p.x * 0.8 - uTime * 1.4)) * 0.3;
          float torn = carried(p + boil, flow, 5.2, 8.0).z + 0.8 * carried(p - boil, flow, 1.9, 6.0).z
            + 0.5 * carried(p + boil * 1.5, flow, 0.8, 3.0).z;
          float white = smoothstep(0.5 - 0.62 * broken, 0.95 - 0.5 * broken, torn + 0.3 * broken)
            * smoothstep(0.0, 0.35, broken);
          c = mix(c, light * (0.4 + 0.3 * torn), white);
          foam = max(foam, white * 0.95);
        }
        if (falling > 0.01) {
          // Falling water: threads dropping faster than the eye follows, glassy at the lip, with
          // wet rock behind the gaps.
          vec2 way = normalize(vCurrent + vec2(0.0001, 0.0));
          vec3 t = threads(vRush.z, vPos.y + uTime * 7.0);
          float white = smoothstep(0.34, 0.78, t.x * 0.55 + t.y * 0.45 + t.z * 0.25 - 0.1);
          vec3 out3 = normalize(vec3(way.x * vRush.y, 1.0, way.y * vRush.y));
          vec3 lit = uSun * (0.06 + 0.26 * max(dot(out3, uSunDir), 0.0)) + uFill;
          vec3 sheet = mix(vec3(0.05, 0.13, 0.13) + 0.05 * t.z, vec3(0.3 + 0.32 * t.y + 0.22 * t.z), white) * lit;
          c = mix(c, sheet + sky * 0.05, falling);
          foam = mix(foam, 0.62 + 0.38 * smoothstep(0.1, 0.6, white + t.y * 0.4), falling);
        }
        // Clear enough to see the bed near the bank; murky by a man's depth.
        float murk = 1.0 - exp(-max(vDepth, 0.0) * 2.1);
        float solid = max(max(mirror, murk * 0.96), foam) * smoothstep(0.0, 0.05, vDepth);
        solid = max(solid, 0.16 * smoothstep(0.0, 0.04, vDepth));
        gl_FragColor = vec4(throughAir(c, vPos), solid);
      }`,
  });
  return { material, uniforms };
}

interface Square {
  ground: THREE.Mesh;
  water: THREE.Mesh | undefined;
  used: number;
}

export async function createGroundView(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  grower: Grower,
  onNear: (mesh: THREE.Mesh, isNew: boolean) => void,
) {
  const texture = await loadGround(renderer);
  const index = gridIndex();
  const materials = Array.from({ length: LEVELS }, (_, l) => groundMaterial(l, texture));
  const water = waterMaterial();
  const mist = createMist(water.uniforms);
  // Built now rather than at the first river; the empty sheet costs nothing to keep.
  const dry = new THREE.BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["depth", 1],
    ["current", 2],
    ["rush", 3],
  ] as const)
    dry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size));
  const drySheet = new THREE.Mesh(dry, water.material);
  drySheet.frustumCulled = false;
  scene.add(drySheet);
  const squares = new Map<string, Square>();
  const asked = new Set<string>();
  let frame = 0;
  /** From high up even the nearest ground is simplified, and no longer fits its own shadow. */
  let isLow = true;

  function build(level: number, x: number, z: number, t: GroundTile): Square {
    const size = LEAF * 2 ** level;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(t.position, 3));
    g.setAttribute("morphY", new THREE.BufferAttribute(t.morphY, 1));
    g.setAttribute("normal", new THREE.BufferAttribute(t.normal, 4, true));
    g.setAttribute("morphNormal", new THREE.BufferAttribute(t.morphNormal, 4, true));
    g.setAttribute("tint", new THREE.BufferAttribute(t.color, 4, true));
    g.setAttribute("morphTint", new THREE.BufferAttribute(t.morphColor, 4, true));
    g.setAttribute("mixture", new THREE.BufferAttribute(t.mix, 4, true));
    g.setIndex(index);
    const middle = new THREE.Vector3(size / 2, (t.minY + t.maxY) / 2, size / 2);
    const radius = Math.hypot(size * Math.SQRT1_2, (t.maxY - t.minY) / 2 + size * 0.05);
    g.boundingSphere = new THREE.Sphere(middle, radius);
    const ground = new THREE.Mesh(g, materials[level]);
    ground.position.set(x * size, 0, z * size);
    ground.updateMatrixWorld();
    ground.matrixAutoUpdate = false;
    ground.visible = false;
    ground.receiveShadow = true;
    ground.renderOrder = 2; // After what stands on it, so covered pixels cost nothing.
    scene.add(ground);
    let sheet: THREE.Mesh | undefined;
    if (t.water?.index.length) {
      const w = new THREE.BufferGeometry();
      w.setAttribute("position", new THREE.BufferAttribute(t.water.position, 3));
      w.setAttribute("depth", new THREE.BufferAttribute(t.water.depth, 1));
      w.setAttribute("current", new THREE.BufferAttribute(t.water.current, 2));
      w.setAttribute("rush", new THREE.BufferAttribute(t.water.rush, 3));
      w.setIndex(new THREE.BufferAttribute(t.water.index, 1));
      w.boundingSphere = g.boundingSphere;
      sheet = new THREE.Mesh(w, water.material);
      sheet.position.copy(ground.position);
      sheet.updateMatrixWorld();
      sheet.matrixAutoUpdate = false;
      sheet.visible = false;
      sheet.renderOrder = 20;
      if (t.water.spray.length) sheet.add(mist.over(t.water.spray));
      scene.add(sheet);
    }
    if (level === 0 && isLow) onNear(ground, true);
    return { ground, water: sheet, used: frame };
  }

  const keyOf = (level: number, x: number, z: number) => `${level}:${x},${z}`;
  function ready(level: number, x: number, z: number, distance: number): Square | undefined {
    const key = keyOf(level, x, z);
    const square = squares.get(key);
    if (square) return square;
    if (!asked.has(key)) {
      asked.add(key);
      // Coarse squares first: they cover for the fine ones still to come.
      const urgency = distance / (4 ** level * 8);
      grower.grow<GroundTile>({ kind: "ground", level, x, z }, urgency, (t) => {
        asked.delete(key);
        squares.set(key, build(level, x, z, t));
      });
    }
    return undefined;
  }

  let waiting = 0;
  function draw(level: number, x: number, z: number, eye: THREE.Vector3) {
    const size = LEAF * 2 ** level;
    const dx = Math.max(x * size - eye.x, 0, eye.x - (x + 1) * size);
    const dz = Math.max(z * size - eye.z, 0, eye.z - (z + 1) * size);
    const distance = Math.hypot(dx, dz, eye.y);
    if (distance > VIEW) return;
    const square = ready(level, x, z, distance);
    if (!square) {
      waiting++;
      return;
    }
    square.used = frame;
    if (level > 0 && distance < rangeOf(level - 1)) {
      const parts = [0, 1, 2, 3].map(
        (k) => [level - 1, x * 2 + (k & 1), z * 2 + (k >> 1)] as const,
      );
      const isReady = parts.map((p) => ready(...p, distance)).every(Boolean);
      if (isReady) {
        for (const p of parts) draw(...p, eye);
        return;
      }
      waiting++;
    }
    square.ground.visible = true;
    if (square.water) square.water.visible = true;
  }

  return {
    water: water.uniforms,
    texture,
    /** Something has broken the surface here. */
    stir(x: number, z: number, strength: number) {
      const rings = water.uniforms.uRings.value;
      const oldest = rings.shift();
      if (oldest) rings.push(oldest.set(x, z, surface.uTime.value, strength));
    },
    /** What is sitting in the water near the player. */
    float(hulls: readonly Hull[]) {
      const { uHulls, uHullSizes, uHullCount } = water.uniforms;
      uHullCount.value = Math.min(HULLS, hulls.length);
      for (let i = 0; i < uHullCount.value; i++) {
        const h = hulls[i];
        if (!h) break;
        uHulls.value[i]?.set(h.ax, h.az, h.bx, h.bz);
        uHullSizes.value[i]?.set(h.radius, h.stir, Number(h.isHollow));
      }
    },
    /** Squares still to come for this view. */
    get waiting() {
      return waiting;
    },
    /** `eye`: player's x and z, with y the height above the ground. */
    update(eye: THREE.Vector3) {
      frame++;
      waiting = 0;
      if (isLow !== eye.y < LOW) {
        isLow = !isLow;
        for (const [key, s] of squares) if (key.startsWith("0:")) onNear(s.ground, isLow);
      }
      for (const s of squares.values()) {
        s.ground.visible = false;
        if (s.water) s.water.visible = false;
      }
      const top = LEVELS - 1;
      const size = LEAF * 2 ** top;
      const reach = Math.ceil(VIEW / size);
      const cx = Math.floor(eye.x / size);
      const cz = Math.floor(eye.z / size);
      for (let x = cx - reach; x <= cx + reach; x++)
        for (let z = cz - reach; z <= cz + reach; z++) draw(top, x, z, eye);
      if (frame % 120) return;
      for (const [key, s] of squares) {
        if (frame - s.used < KEEP_FRAMES) continue;
        if (key.startsWith("0:")) onNear(s.ground, false);
        scene.remove(s.ground);
        s.ground.geometry.dispose();
        if (s.water) {
          scene.remove(s.water);
          s.water.geometry.dispose();
          for (const m of s.water.children) if (m instanceof THREE.Mesh) m.geometry.dispose();
        }
        squares.delete(key);
      }
    },
  };
}
