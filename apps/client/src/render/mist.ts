import * as THREE from "three";
import { AIR_GLSL, addAirUniforms } from "./atmosphere";
import { surface } from "./surface";

interface Light {
  uSun: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uFill: { value: THREE.Color };
}

/** Spray hanging below waterfalls: soft puffs that swell, rise and drift off. */
export function createMist({ uSun, uSunDir, uFill }: Light) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: { uSun, uSunDir, uFill, uTime: surface.uTime, ...addAirUniforms() },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 puff;
      attribute float seed;
      uniform float uTime;
      varying vec2 vUv; varying float vFade, vSeed; varying vec3 vPos;
      void main() {
        vUv = position.xy * 2.0;
        vSeed = seed;
        float life = fract(uTime * (0.13 + 0.07 * seed) + seed * 7.0);
        vec3 p = (modelMatrix * vec4(puff.xyz, 1.0)).xyz;
        p.x += sin(seed * 40.0) * (1.0 + life * 2.5) + life * 1.2;
        p.z += cos(seed * 57.0) * (1.0 + life * 2.5);
        p.y += 0.4 + life * (2.0 + 4.0 * fract(seed * 13.0));
        float size = 2.2 + 4.2 * life;
        float d = distance(cameraPosition, p);
        // Thins out as you walk into it, so it never fills the screen.
        vFade = puff.w * sin(life * 3.14159) * smoothstep(2.5, 11.0, d) * (1.0 - smoothstep(350.0, 600.0, d));
        vec4 v = viewMatrix * vec4(p, 1.0);
        v.xy += position.xy * size * step(0.004, vFade);
        vPos = p;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      uniform vec3 uSun, uSunDir, uFill;
      ${AIR_GLSL}
      varying vec2 vUv; varying float vFade, vSeed; varying vec3 vPos;
      void main() {
        float r = dot(vUv, vUv);
        float lump = 0.75 + 0.25 * sin(vUv.x * 4.0 + vSeed * 30.0) * cos(vUv.y * 3.4 + vSeed * 17.0);
        float a = max(0.0, 1.0 - r) * max(0.0, 1.0 - r) * lump * vFade * 0.3;
        if (a < 0.003) discard;
        vec3 light = uSun * max(uSunDir.y, 0.0) * 0.28 + uFill * 1.1;
        gl_FragColor = vec4(throughAir(light * 0.8, vPos), a);
      }`,
  });
  return {
    /** `spray`: x, y, z and strength of each place it rises from. */
    over(spray: Float32Array) {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(quad.getIndex());
      g.setAttribute("position", quad.getAttribute("position"));
      const puffs = new THREE.InstancedBufferAttribute(spray, 4);
      const count = spray.length / 4;
      const seeds = Float32Array.from({ length: count }, (_, i) => (i * 0.61803 + 0.11) % 1);
      g.setAttribute("puff", puffs);
      g.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 1));
      g.instanceCount = count;
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 28;
      return mesh;
    },
  };
}
