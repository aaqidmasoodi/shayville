import * as THREE from "three";
import type { Weather } from "../game/weather";
import { air } from "./atmosphere";

/** Read by everything the weather falls on. */
export const weather = {
  /** Rain falling, wet ground, lying snow, heat. */
  uWeather: { value: new THREE.Vector4() },
};

export const WEATHER_GLSL = `
  uniform vec4 uWeather;
  float dropHash(vec2 p) {
    p = fract(mod(p, 289.0) * vec2(0.1031, 0.1030));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x * 97.0);
  }
  float blots(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(dropHash(i), dropHash(i + vec2(1, 0)), f.x), mix(dropHash(i + vec2(0, 1)), dropHash(i + 1.0), f.x), f.y);
  }
  /** Rings where raindrops land, as a slope. */
  vec2 dropRings(vec2 p, float time) {
    vec2 sum = vec2(0.0);
    for (int k = 0; k < 2; k++) {
      vec2 q = p * (1.6 + float(k) * 0.9) + float(k) * 7.3;
      vec2 cell = floor(q), f = fract(q) - 0.5;
      float beat = time * 0.9 + dropHash(cell);
      float t = fract(beat);
      vec2 at = (vec2(dropHash(cell + floor(beat)), dropHash(cell + 7.7 + floor(beat))) - 0.5) * 0.5;
      vec2 d = f - at;
      float r = length(d);
      float ring = r - t * 0.28;
      sum += d / max(r, 0.01) * sin(ring * 55.0) * exp(-ring * ring * 700.0) * (1.0 - t) * smoothstep(0.5, 0.4, max(abs(f.x), abs(f.y)));
    }
    return sum * uWeather.x;
  }`;

/** Darken what is wet and whiten what snow lies on. Expects `diffuseColor`. */
const soak = (position: string, normal: string) => `
  #ifndef DETAIL_REST // People shake it off.
  if (uWeather.y + uWeather.z > 0.001) {
    float upward = ${normal}.y;
    float patchy = blots(${position}.xz * 0.6) * 0.6 + blots(${position}.xz * 2.7) * 0.4;
    diffuseColor.rgb *= mix(1.0, 0.56, uWeather.y * smoothstep(-0.4, 0.5, upward));
    float lying = smoothstep(0.0, 0.25, uWeather.z * 1.25 - patchy * 0.75 - smoothstep(0.75, 0.3, upward)) * step(0.001, uWeather.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.87), lying * 0.94);
  }
  #endif`;

/** Let rain and snow change a material, in scenes that have weather. */
export function addWeather(
  shader: THREE.WebGLProgramParametersWithUniforms,
  position: string,
  normal: string,
  after: string,
) {
  if (!air.isOpen) return;
  Object.assign(shader.uniforms, weather);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${WEATHER_GLSL}`)
    .replace(after, `${after}\n${soak(position, normal)}`);
}

const DROPS = 5000;
const FLAKES = 6000;
const GRAINS = 3000;

/**
 * Rain, snow and blown sand: a box of them that stays around your head. Each drop has its
 * own place in the world and wraps round as you move, so they never seem to follow you.
 */
export function createWeather(scene: THREE.Scene) {
  const common = {
    uTime: { value: 0 },
    uLight: { value: new THREE.Color() },
    uWindNow: { value: new THREE.Vector2(1.4, 0.5) },
  };
  const quad = new THREE.PlaneGeometry(1, 1);
  const layer = (count: number, body: string, shade: string) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.getIndex());
    g.setAttribute("position", quad.getAttribute("position"));
    const seeds = new Float32Array(count * 4);
    let s = 11;
    for (let i = 0; i < seeds.length; i++) {
      s = (s * 16807) % 2147483647;
      seeds[i] = s / 2147483647;
    }
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
    const amount = { value: 0 };
    const material = new THREE.ShaderMaterial({
      uniforms: { ...common, uAmount: amount },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 seed;
        uniform float uTime, uAmount; uniform vec2 uWindNow;
        varying vec2 vUv; varying float vFade;
        /** Wrap a moving point into a box around the eye. */
        vec3 around(vec3 moved, vec3 box) {
          return mod(moved - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
        }
        void main() {
          vUv = position.xy * 2.0;
          vec3 p, along; float wide, tall;
          ${body}
          vec3 to = normalize(cameraPosition - p);
          vec3 side = normalize(cross(along, to));
          float d = distance(cameraPosition, p);
          // Never thinner than a pixel: grow it and let it fade instead, so nothing sparkles.
          float least = d * 0.0011;
          vFade *= min(1.0, wide / least) * smoothstep(0.5, 1.6, d);
          p += side * position.x * max(wide, least) + along * position.y * tall;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 uLight; varying vec2 vUv; varying float vFade;
        void main() { ${shade} }`,
    });
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 40;
    mesh.visible = false;
    scene.add(mesh);
    return (much: number) => {
      mesh.visible = much > 0.01;
      amount.value = much;
      g.instanceCount = Math.ceil(count * much);
    };
  };
  const setRain = layer(
    DROPS,
    `vec3 box = vec3(26.0, 15.0, 26.0);
    vec3 fall = vec3(uWindNow.x * 1.3, -(9.0 + 2.5 * seed.w), uWindNow.y * 1.3);
    p = around(seed.xyz * box + fall * uTime, box);
    along = normalize(fall);
    wide = 0.0055; tall = 0.42 + 0.3 * seed.w;
    vFade = smoothstep(13.0, 8.0, distance(cameraPosition.xz, p.xz));`,
    `float a = (1.0 - abs(vUv.x)) * (1.0 - vUv.y * vUv.y);
    gl_FragColor = vec4(uLight * 1.15, a * vFade * 0.42);`,
  );
  const setSnow = layer(
    FLAKES,
    `vec3 box = vec3(22.0, 12.0, 22.0);
    vec3 fall = vec3(uWindNow.x * 0.7, -(0.9 + 0.6 * seed.w), uWindNow.y * 0.7);
    vec3 sway = vec3(sin(uTime * (0.7 + seed.x) + seed.w * 40.0), 0.0, cos(uTime * (0.6 + seed.y) + seed.z * 40.0)) * 0.35;
    p = around(seed.xyz * box + fall * uTime + sway, box);
    along = vec3(0.0, 1.0, 0.0);
    wide = tall = 0.018 + 0.026 * seed.w;
    vFade = smoothstep(11.0, 7.0, distance(cameraPosition.xz, p.xz));
    tall = max(tall, distance(cameraPosition, p) * 0.0011);`,
    `float a = 1.0 - smoothstep(0.2, 1.0, length(vUv));
    gl_FragColor = vec4(uLight * 1.5, a * vFade * 0.9);`,
  );
  const setDust = layer(
    GRAINS,
    `vec3 box = vec3(24.0, 8.0, 24.0);
    vec3 blow = vec3(uWindNow.x * 7.0, 0.35 * sin(seed.w * 30.0), uWindNow.y * 7.0) * (0.75 + 0.5 * seed.w);
    vec3 eddy = vec3(0.0, sin(uTime * 1.7 + seed.x * 30.0) * 0.4, 0.0);
    p = around(seed.xyz * box + blow * uTime + eddy, box);
    along = normalize(blow);
    wide = 0.009; tall = 0.16 + 0.3 * seed.z;
    vFade = smoothstep(12.0, 7.0, distance(cameraPosition.xz, p.xz));`,
    `float a = (1.0 - vUv.y * vUv.y) * (1.0 - abs(vUv.x));
    gl_FragColor = vec4(uLight * vec3(1.15, 0.82, 0.5), a * vFade * 0.5);`,
  );
  return {
    update(now: Weather, time: number, light: THREE.Color) {
      common.uTime.value = time;
      common.uLight.value.copy(light);
      weather.uWeather.value.set(now.rain, now.wet, now.cover, now.heat);
      setRain(now.rain);
      setSnow(now.snow);
      setDust(now.dust);
    },
  };
}
