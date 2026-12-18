import * as THREE from "three";
import { AIR_GLSL, addAirUniforms } from "./atmosphere";

const ROOM = 420;

/**
 * Drops thrown up by a splash, and bubbles let go under water. Every one is worked out by the
 * graphics card from where and when it started, so they cost next to nothing.
 */
export function createSplashes(scene: THREE.Scene) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(quad.getIndex());
  g.setAttribute("position", quad.getAttribute("position"));
  const starts = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 4).fill(-99), 4);
  const throws = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
  starts.setUsage(THREE.DynamicDrawUsage);
  throws.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("start", starts);
  g.setAttribute("thrown", throws);
  const uniforms = {
    uTime: { value: 0 },
    uLight: { value: new THREE.Color() },
    ...addAirUniforms(),
  };
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec4 start, thrown; // Place and time; speed and size. Bubbles have a size below 0.
        uniform float uTime;
        varying vec2 vUv; varying float vFade, vBubble; varying vec3 vPos;
        void main() {
          vUv = position.xy * 2.0;
          float age = uTime - start.w;
          vBubble = step(thrown.w, 0.0);
          float size = abs(thrown.w);
          float life = vBubble > 0.5 ? thrown.y : max(0.25, thrown.y * 0.204 + 0.1);
          vFade = step(0.0, age) * (1.0 - smoothstep(life * 0.7, life, age));
          vec3 p = start.xyz;
          vec3 along = vec3(0.0, 1.0, 0.0);
          if (vBubble > 0.5) {
            p.y += age * 0.75;
            p.xz += thrown.xz * age + 0.03 * vec2(sin(age * 9.0 + start.x * 40.0), cos(age * 8.0 + start.z * 40.0));
          } else {
            vec3 v = thrown.xyz - vec3(0.0, 9.8 * age, 0.0);
            p += thrown.xyz * age - vec3(0.0, 4.9 * age * age, 0.0);
            along = normalize(v + vec3(0.0, 0.001, 0.0));
            size *= 1.0 + 0.7 * age;
          }
          vec3 to = cameraPosition - p;
          float d = length(to);
          vec3 side = normalize(cross(along, to / d) + vec3(0.00001, 0.0, 0.0));
          vec3 top = vBubble > 0.5 ? normalize(cross(to / d, side)) : along;
          float least = d * 0.0012;
          vFade *= min(1.0, size / least) * smoothstep(0.5, 1.4, d);
          size = max(size, least) * step(0.001, vFade);
          p += side * position.x * size + top * position.y * size * (vBubble > 0.5 ? 1.0 : 1.9);
          vPos = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uLight;
        ${AIR_GLSL}
        varying vec2 vUv; varying float vFade, vBubble; varying vec3 vPos;
        void main() {
          float r = length(vUv);
          float drop = 1.0 - smoothstep(0.35, 1.0, r);
          // A bubble is bright at its rim, with a glint of sky near the top.
          float rim = smoothstep(0.45, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r)) + 0.9 * (1.0 - smoothstep(0.0, 0.3, length(vUv - vec2(-0.25, 0.35))));
          float a = mix(drop * 0.72, rim * 0.6, vBubble) * vFade;
          if (a < 0.004) discard;
          gl_FragColor = vec4(throughAir(uLight * mix(1.0, 1.3, vBubble), vPos), a);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  scene.add(mesh);

  let next = 0;
  const put = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
  ) => {
    starts.setXYZW(next, x, y, z, uniforms.uTime.value + Math.random() * 0.05);
    throws.setXYZW(next, vx, vy, vz, size);
    starts.needsUpdate = throws.needsUpdate = true;
    next = (next + 1) % ROOM;
  };
  return {
    update(time: number, light: THREE.Color) {
      uniforms.uTime.value = time;
      uniforms.uLight.value.copy(light);
    },
    /** A crown of drops. `force` 0.2 is a footstep, 1 a jump from a height; `along` is her speed. */
    burst(
      x: number,
      y: number,
      z: number,
      force: number,
      along: readonly [number, number] = [0, 0],
    ) {
      const count = Math.round(10 + force * 90);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const isCrown = Math.random() < 0.7;
        const out = (isCrown ? 0.9 + Math.random() * 0.9 : Math.random() * 0.5) * (0.5 + force);
        const up =
          (isCrown ? 1.2 + Math.random() * 1.6 : 2 + Math.random() * 2.6) * (0.45 + force * 0.85);
        const r = (0.08 + force * 0.2) * (0.6 + Math.random() * 0.6);
        put(
          x + Math.cos(a) * r,
          y,
          z + Math.sin(a) * r,
          Math.cos(a) * out + along[0] * 0.4,
          up,
          Math.sin(a) * out + along[1] * 0.4,
          (0.008 + Math.random() ** 2 * 0.03) * (0.75 + force * 0.5),
        );
      }
    },
    /** One drop falling from wet clothes. */
    drip: (x: number, y: number, z: number) => put(x, y, z, 0, 0.6, 0, 0.009),
    /** Air let go under water; it lasts until it meets the surface `depth` above. */
    bubbles(x: number, y: number, z: number, depth: number, count: number) {
      for (let i = 0; i < count; i++) {
        const wander = () => (Math.random() - 0.5) * 0.12;
        const spread = () => (Math.random() - 0.5) * 0.16;
        const size = 0.012 + Math.random() ** 2 * 0.04;
        put(
          x + spread(),
          y + spread(),
          z + spread(),
          wander(),
          Math.max(0.1, depth / 0.75),
          wander(),
          -size,
        );
      }
    },
  };
}
