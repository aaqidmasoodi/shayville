import * as THREE from "three";
import type { Mood } from "../game/mood";
import { LOOKS, type Look } from "./looks";
import { bakeLut, LUT_SIZE } from "./lut";

/**
 * HDR scene -> quarter-size bloom -> one final pass that does tone mapping, the LUT
 * grade, vignette and dithering together. Keeping it to one full-size pass matters:
 * fill rate is what integrated GPUs run out of first.
 */
const VERTEX = `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function lutTexture(data: Uint8Array<ArrayBuffer>) {
  const t = new THREE.Data3DTexture(data, LUT_SIZE, LUT_SIZE, LUT_SIZE);
  t.format = THREE.RGBAFormat;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });

export function createPost(renderer: THREE.WebGLRenderer) {
  // HDR colour in 32 bits a pixel instead of 64: half the memory traffic, no alpha needed.
  const hdr = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } as const;
  const options = { ...hdr, depthBuffer: false } as const;
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    ...hdr,
    samples: 4,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType),
  });
  const bloomA = new THREE.WebGLRenderTarget(1, 1, options);
  const bloomB = new THREE.WebGLRenderTarget(1, 1, options);

  // Contact shading, at half size: two passes, one to find it and one to smooth it.
  const shadeOptions = { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false };
  const shadeA = new THREE.WebGLRenderTarget(1, 1, shadeOptions);
  const shadeB = new THREE.WebGLRenderTarget(1, 1, shadeOptions);
  shadeA.texture.minFilter = shadeA.texture.magFilter = THREE.NearestFilter;
  const occlude = pass(
    {
      uDepth: { value: sceneTarget.depthTexture },
      uLens: { value: new THREE.Vector4() },
      uTexel: { value: new THREE.Vector2() },
    },
    `varying vec2 vUv;
    uniform highp sampler2D uDepth;
    uniform vec4 uLens; // Half the view's width and height at 1 m, then two depth constants.
    uniform vec2 uTexel;
    float distanceAt(vec2 uv) { return uLens.z / (textureLod(uDepth, uv, 0.0).r + uLens.w); }
    vec3 at(vec2 uv) { float d = distanceAt(uv); return vec3((uv * 2.0 - 1.0) * uLens.xy * d, -d); }
    void main() {
      vec3 p = at(vUv);
      float far = -p.z;
      if (far > 420.0 || far < 0.0) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
      // The flatter of the two neighbours each way, so edges don't bend the surface.
      vec3 l = p - at(vUv - vec2(uTexel.x, 0.0)), r = at(vUv + vec2(uTexel.x, 0.0)) - p;
      vec3 b = p - at(vUv - vec2(0.0, uTexel.y)), t = at(vUv + vec2(0.0, uTexel.y)) - p;
      vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
      float reach = clamp(far * 0.035, 0.55, 5.0);
      vec2 size = reach / (uLens.xy * far) * 0.5;
      vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
      float turn = (cell.x * 4.0 + cell.y + mod(cell.x + cell.y, 2.0) * 8.0) * 0.3927;
      float sum = 0.0;
      for (int i = 0; i < 9; i++) {
        float k = (float(i) + 0.6) / 9.0;
        float a = float(i) * 2.39996 + turn;
        vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * size) - p;
        float d2 = dot(v, v);
        float near = max(0.0, 1.0 - d2 / (reach * reach));
        sum += near * max(0.0, dot(v, n) - 0.012 * far * 0.1 - 0.015) / (sqrt(d2) + 0.02);
      }
      float shade = 1.0 - clamp(sum * 0.3, 0.0, 0.85);
      gl_FragColor = vec4(mix(shade, 1.0, smoothstep(160.0, 420.0, far)), far, 0.0, 1.0);
    }`,
  );
  const smoothShade = pass(
    { uTex: { value: shadeA.texture }, uTexel: { value: new THREE.Vector2() } },
    `varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel;
    void main() {
      vec2 here = texture2D(uTex, vUv).rg;
      vec2 sum = vec2(0.0);
      for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) {
        vec2 s = texture2D(uTex, vUv + (vec2(x, y) - 1.5) * uTexel).rg;
        sum += vec2(s.r, 1.0) * step(abs(s.g - here.g), 0.06 * here.g + 0.05);
      }
      gl_FragColor = vec4(sum.y > 0.0 ? sum.x / sum.y : here.r, here.g, 0.0, 1.0);
    }`,
  );
  let hasShade = true;

  const bright = pass(
    { uScene: { value: sceneTarget.texture }, uTexel: { value: new THREE.Vector2() } },
    `varying vec2 vUv; uniform sampler2D uScene; uniform vec2 uTexel;
    vec3 tap(vec2 o) { return min(texture2D(uScene, vUv + o * uTexel).rgb, vec3(12.0)); }
    void main() {
      vec3 c = (tap(vec2(-1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1))) * 0.25;
      float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(0.9, 2.2, l), 1.0);
    }`,
  );
  const blur = pass(
    { uTex: { value: bloomA.texture }, uDir: { value: new THREE.Vector2() } },
    `varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir;
    void main() {
      vec3 c = texture2D(uTex, vUv).rgb * 0.227027;
      c += (texture2D(uTex, vUv + uDir * 1.384615).rgb + texture2D(uTex, vUv - uDir * 1.384615).rgb) * 0.316216;
      c += (texture2D(uTex, vUv + uDir * 3.230769).rgb + texture2D(uTex, vUv - uDir * 3.230769).rgb) * 0.070270;
      gl_FragColor = vec4(c, 1.0);
    }`,
  );
  const final = pass(
    {
      uScene: { value: sceneTarget.texture },
      uBloom: { value: bloomA.texture },
      uShade: { value: shadeB.texture },
      uShadeAmount: { value: 1 },
      uDay: { value: lutTexture(bakeLut(LOOKS[0].day)) },
      uNight: { value: lutTexture(bakeLut(LOOKS[0].night)) },
      uMix: { value: 0 },
      uExposure: { value: 1 },
      uBloomAmount: { value: 0 },
      uHeat: { value: new THREE.Vector4() },
    },
    `precision highp sampler3D;
    varying vec2 vUv;
    uniform sampler2D uScene, uBloom, uShade;
    uniform sampler3D uDay, uNight;
    uniform float uMix, uExposure, uBloomAmount, uShadeAmount;
    uniform vec4 uHeat; // How hot, time, height of the horizon on screen.
    vec3 filmic(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    void main() {
      vec2 uv = vUv;
      if (uHeat.x > 0.01) {
        // Hot air rising off far ground bends what you see through it.
        float far = texture2D(uShade, vUv).g;
        float near = smoothstep(0.16, 0.0, abs(vUv.y - uHeat.z)) * smoothstep(60.0, 260.0, far);
        float t = uHeat.y;
        uv += vec2(sin(vUv.y * 310.0 - t * 5.1) + sin(vUv.y * 170.0 - t * 3.7 + vUv.x * 21.0), 0.6 * sin(vUv.y * 230.0 - t * 6.3 + vUv.x * 40.0)) * 0.00075 * near * uHeat.x;
      }
      vec3 c = texture2D(uScene, uv).rgb;
      // Shade goes a little warm, as light in a corner has bounced off the walls.
      float shade = mix(1.0, texture2D(uShade, vUv).r, uShadeAmount);
      c *= mix(vec3(shade), pow(vec3(shade), vec3(0.86, 1.0, 1.1)), 0.7);
      c += texture2D(uBloom, vUv).rgb * uBloomAmount;
      vec2 q = vUv - 0.5;
      c *= 1.0 - dot(q, q) * 0.55;
      c = pow(filmic(c * uExposure * 0.62), vec3(1.0 / 2.2));
      vec3 uvw = c * ${((LUT_SIZE - 1) / LUT_SIZE).toFixed(6)} + ${(0.5 / LUT_SIZE).toFixed(6)};
      c = mix(texture(uDay, uvw).rgb, texture(uNight, uvw).rgb, uMix);
      float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor = vec4(c + (noise - 0.5) / 255.0, 1.0);
    }`,
  );

  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  const quad = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(triangle, final);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera();
  const draw = (material: THREE.Material, target: THREE.WebGLRenderTarget | null) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCamera);
  };
  const setUniform = (m: THREE.ShaderMaterial, name: string, value: unknown) => {
    const u = m.uniforms[name];
    if (u) u.value = value;
  };
  const direction = new THREE.Vector2();
  const lens = new THREE.Vector4();
  const hot = new THREE.Vector4();
  const forward = new THREE.Vector3();
  let look = LOOKS[0];

  return {
    /** Compile the scene's shaders up front, for the target they'll really be drawn to. */
    async prepare(scene: THREE.Scene, camera: THREE.Camera) {
      renderer.setRenderTarget(sceneTarget);
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      await ready;
    },
    resize(width: number, height: number) {
      sceneTarget.setSize(width, height);
      const w = Math.max(1, Math.round(width / 4));
      const h = Math.max(1, Math.round(height / 4));
      const halfW = Math.max(1, Math.round(width / 2));
      const halfH = Math.max(1, Math.round(height / 2));
      shadeA.setSize(halfW, halfH);
      shadeB.setSize(halfW, halfH);
      setUniform(occlude, "uTexel", new THREE.Vector2(1 / halfW, 1 / halfH));
      setUniform(smoothShade, "uTexel", new THREE.Vector2(1 / halfW, 1 / halfH));
      bloomA.setSize(w, h);
      bloomB.setSize(w, h);
      setUniform(bright, "uTexel", new THREE.Vector2(1 / width, 1 / height));
    },
    setLook(next: Look) {
      look = next;
      for (const [name, grade] of [
        ["uDay", next.day],
        ["uNight", next.night],
      ] as const) {
        final.uniforms[name]?.value.dispose();
        setUniform(final, name, lutTexture(bakeLut(grade)));
      }
    },
    /** Contact shading can be turned off on machines that struggle. */
    setShading(on: boolean) {
      hasShade = on;
    },
    render(
      scene: THREE.Scene,
      camera: THREE.PerspectiveCamera,
      mood: Mood,
      night: number,
      heat = 0,
      time = 0,
    ) {
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      if (hasShade) {
        const { near, far } = camera;
        const tall = Math.tan((camera.fov * Math.PI) / 360);
        const k = near / (far - near);
        // Distance from stored depth, whichever way round the depth buffer runs.
        if (camera.reversedDepth) lens.set(tall * camera.aspect, tall, far * k, k);
        else lens.set(tall * camera.aspect, tall, -far * k, -far / (far - near));
        setUniform(occlude, "uLens", lens);
        draw(occlude, shadeA);
        draw(smoothShade, shadeB);
      }
      setUniform(final, "uShadeAmount", hasShade ? 1 : 0);
      draw(bright, bloomA);
      for (const spread of [1, 2.5]) {
        setUniform(blur, "uTex", bloomA.texture);
        setUniform(blur, "uDir", direction.set(spread / bloomA.width, 0));
        draw(blur, bloomB);
        setUniform(blur, "uTex", bloomB.texture);
        setUniform(blur, "uDir", direction.set(0, spread / bloomA.height));
        draw(blur, bloomA);
      }
      const pitch = Math.asin(camera.getWorldDirection(forward).y);
      const level = 0.5 - Math.tan(pitch) / (2 * Math.tan((camera.fov * Math.PI) / 360));
      setUniform(final, "uHeat", hot.set(heat * (hasShade ? 1 : 0), time, level, 0));
      setUniform(final, "uMix", night);
      setUniform(final, "uExposure", mood.exposure * look.exposure);
      setUniform(final, "uBloomAmount", mood.bloom * look.bloom);
      draw(final, null);
    },
  };
}
