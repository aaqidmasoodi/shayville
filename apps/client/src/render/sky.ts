import * as THREE from "three";
import type { Mood } from "../game/mood";

/** Gradient dome with a sun, moon and stars. One draw call, no textures. */
export function createSky() {
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uLight: { value: new THREE.Color() },
    uLightDir: { value: new THREE.Vector3() },
    uStars: { value: 0 },
    uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        // Rotation only, pinned to the far plane.
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position = vec4(p.xy, 0.0, p.w);
        #else
          gl_Position = p.xyww;
        #endif
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uZenith, uHorizon, uLight, uLightDir;
      uniform float uStars, uTime;
      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-up * 3.2));
        float facing = max(dot(d, uLightDir), 0.0);
        float isSun = 1.0 - step(0.16, uStars);
        c += uLight * (pow(facing, 6.0) * 0.16 + pow(facing, 60.0) * 0.3) * mix(0.12, 1.0, isSun);
        c += uLight * smoothstep(0.9993, 0.9996, facing) * mix(1.6, 9.0, isSun);
        vec3 grid = d * 130.0;
        float seed = hash31(floor(grid));
        float star = step(0.9965, seed) * (1.0 - smoothstep(0.1, 0.42, length(fract(grid) - 0.5)));
        float twinkle = 0.75 + 0.25 * sin(uTime * 2.0 + seed * 9000.0);
        c += vec3(0.8, 0.88, 1.0) * star * twinkle * uStars * smoothstep(0.02, 0.3, d.y) * 1.3;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // After opaque geometry, so hidden sky pixels cost nothing.
  return {
    mesh,
    apply(mood: Mood, time: number) {
      uniforms.uZenith.value.setRGB(...mood.zenith);
      uniforms.uHorizon.value.setRGB(...mood.horizon);
      uniforms.uLight.value.setRGB(...mood.light);
      uniforms.uLightDir.value.set(...mood.lightDir);
      uniforms.uStars.value = mood.stars;
      uniforms.uTime.value = time;
    },
  };
}
