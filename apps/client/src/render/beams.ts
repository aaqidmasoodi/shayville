import * as THREE from "three";
import { addAirUniforms } from "./atmosphere";

const BEAMS = 26;

/** Shafts of sun slanting down through the water, seen only from below. */
export function createBeams(scene: THREE.Scene) {
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(quad.getIndex());
  g.setAttribute("position", quad.getAttribute("position"));
  const seeds = Float32Array.from(
    { length: BEAMS * 4 },
    (_, i) => (i * 0.754877 + 0.17 * (i % 4)) % 1,
  );
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  const uniforms = {
    uLight: { value: new THREE.Color() },
    uSlant: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    ...addAirUniforms(),
  };
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 seed;
        uniform vec3 uSlant; uniform vec4 uDeep; uniform float uTime;
        varying vec2 vUv; varying float vFade;
        void main() {
          vUv = vec2(position.x * 2.0, -position.y);
          vec2 box = vec2(22.0);
          // Each has its own place in the river, so they stay put as you swim past.
          vec2 at = mod(seed.xy * box - cameraPosition.xz + box * 0.5, box) - box * 0.5 + cameraPosition.xz;
          vec3 top = vec3(at.x, uDeep.x, at.y);
          vec3 side = normalize(cross(uSlant, cameraPosition - top) + vec3(0.0001));
          vec3 p = top - uSlant * (-position.y) * (5.0 + 4.0 * seed.z) + side * position.x * (0.35 + 1.1 * seed.w) * (0.7 + 0.5 * vUv.y);
          float d = length(at - cameraPosition.xz);
          float beat = 0.5 + 0.5 * sin(uTime * (0.35 + 0.5 * seed.z) + seed.w * 40.0);
          vFade = smoothstep(1.0, 3.5, d) * smoothstep(11.0, 7.0, d) * beat * beat;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uLight;
        varying vec2 vUv; varying float vFade;
        void main() {
          float across = 1.0 - vUv.x * vUv.x;
          float a = across * across * (1.0 - vUv.y) * (1.0 - vUv.y) * vFade;
          gl_FragColor = vec4(uLight * a, 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 25;
  mesh.visible = false;
  scene.add(mesh);
  return {
    mesh,
    update(
      isUnder: boolean,
      strength: number,
      sun: THREE.Color,
      sunDir: THREE.Vector3,
      time: number,
    ) {
      mesh.visible = isUnder && strength > 0.02;
      if (!mesh.visible) return;
      uniforms.uTime.value = time;
      uniforms.uLight.value.copy(sun).multiplyScalar(0.05);
      const { g: green } = uniforms.uLight.value;
      uniforms.uLight.value.setRGB(green * 0.5, green, green * 0.85);
      // Light bends towards the vertical as it enters.
      uniforms.uSlant.value
        .set(sunDir.x * 0.75, Math.max(0.55, sunDir.y), sunDir.z * 0.75)
        .normalize();
    },
  };
}
