import * as THREE from "three";
import type { Box } from "../game/collision";
import type { Detail } from "./assets";
import { addAir, air } from "./atmosphere";
import { FIRELIGHT_GLSL, firelight } from "./fire";
import { addWeather } from "./weather";

/**
 * One shared upgrade for every Lambert material: baked sky occlusion, plus optional
 * scanned detail and swaying cloth. All of it runs in the normal forward pass.
 */
export interface SurfaceUniforms {
  uAo: { value: THREE.Texture | null };
  uAoRect: { value: THREE.Vector4 };
  uTime: { value: number };
  /** Where the player is, for things that fade with distance. */
  uEye: { value: THREE.Vector3 };
}

export const surface: SurfaceUniforms = {
  uAo: { value: null },
  uAoRect: { value: new THREE.Vector4() },
  uTime: { value: 0 },
  uEye: { value: new THREE.Vector3() },
};

/**
 * Three rotates its shadow blur by a pattern fixed to the screen, which makes shadow
 * edges crawl whenever the camera moves. Use a fixed 3x3 grid of filtered taps instead.
 */
function steadyShadows() {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = chunk.indexOf("shadow = (", chunk.indexOf("float phi = interleavedGradientNoise"));
  const end = chunk.indexOf("* 0.2;", start);
  if (start < 0 || end < 0)
    throw new Error("three's shadow shader changed; update steadyShadows()");
  const taps = [-1, 0, 1].flatMap((x) =>
    [-1, 0, 1].map((y) => {
      const weight = (2 - Math.abs(x)) * (2 - Math.abs(y));
      return `${weight}.0 * texture(shadowMap, vec3(shadowCoord.xy + vec2(${x}.0, ${y}.0) * radius * 0.4, shadowCoord.z))`;
    }),
  );
  THREE.ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, start)}shadow = (${taps.join(" + ")}) / 16.0;${chunk.slice(end + "* 0.2;".length)}`;
}
steadyShadows();

const AO_SIZE = 256;

/**
 * Top-down occlusion, computed once at load. Red: contact darkening near the foot of
 * solid things. Green: how much open sky reaches this spot (roofs block it).
 */
export function bakeOcclusion(solids: readonly Box[], roofs: readonly Box[], rect: THREE.Vector4) {
  const data = new Uint8Array(AO_SIZE * AO_SIZE * 4);
  const grounded = solids.filter((b) => b.minY < 0.2 && b.maxY > 0.3);
  const outside = (b: Box, x: number, z: number) =>
    Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
  for (let j = 0; j < AO_SIZE; j++) {
    for (let i = 0; i < AO_SIZE; i++) {
      const x = rect.x + ((i + 0.5) / AO_SIZE) * rect.z;
      const z = rect.y + ((j + 0.5) / AO_SIZE) * rect.w;
      let contact = 1;
      for (const b of grounded) {
        const d = outside(b, x, z);
        if (d > 3) continue;
        const strength = 0.5 * Math.min(1, b.maxY / 1.5);
        contact *= 1 - strength * Math.exp(-d / 0.45);
      }
      let sky = 1;
      for (const b of roofs) {
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        const inset = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
        sky = Math.min(sky, 1 - 0.72 * Math.min(1, inset / 1.8));
      }
      const o = (j * AO_SIZE + i) * 4;
      data[o] = contact * 255;
      data[o + 1] = sky * 255;
      data[o + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, AO_SIZE, AO_SIZE);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  surface.uAo.value = texture;
  surface.uAoRect.value.copy(rect);
}

/** Let fires light a material, in scenes that have them. */
export function addFirelight(
  shader: THREE.WebGLProgramParametersWithUniforms,
  position: string,
  normal: string,
) {
  if (!air.isOpen) return;
  Object.assign(shader.uniforms, firelight);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${FIRELIGHT_GLSL}`)
    .replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      reflectedLight.directDiffuse += firelight(${position}, ${normal}) * BRDF_Lambert(diffuseColor.rgb);`,
    );
}

interface SurfaceOptions {
  /** Scanned material projected along world axes, so nothing needs UVs. */
  detail?: Detail;
  /** 0..1, how strongly the scan's colour variation shows through our own colour. */
  strength?: number;
  /** Blend all three projections: smoother on round shapes, three times the texture reads. */
  round?: boolean;
  /** Only ever seen from above, like the ground: a single plain projection. */
  flat?: boolean;
  /** Project in the mesh's rest pose, for things that move. Colour only. */
  followsMesh?: boolean;
  /** Vertices move by their `sway` attribute. */
  sway?: boolean;
  /** A boat: rocks while it lies at the level of the water. */
  bob?: boolean;
  /** Can get wet: how high up the body, in metres, and how wet. */
  soak?: { value: THREE.Vector2 };
  /**
   * Worn beneath something: drawn as if this many metres further off, so that it shows through
   * an open hem but a bent knee never pokes through the cloth.
   */
  beneath?: { value: number };
  /** Lamplit from inside: glows by this much, in some houses more than others. */
  glow?: { value: number };
  /** Foliage: lit by its crown's shape from either side, and moved by the wind. */
  leaf?: boolean;
  /** Shrink away between these two distances from the player, instead of popping out. */
  fade?: readonly [number, number];
}

export function surfaceMaterial(
  params: THREE.MeshLambertMaterialParameters,
  {
    detail,
    strength = 0.8,
    round = false,
    flat = false,
    followsMesh = false,
    sway = false,
    bob = false,
    soak,
    beneath,
    leaf = false,
    fade,
    glow,
  }: SurfaceOptions = {},
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    // Cast from the sunlit side. Three's default casts from the far side, which lets a line
    // of light through where a wall meets the floor.
    shadowSide: params.side ?? THREE.FrontSide,
    ...params,
  });
  const defines = [
    detail && "DETAIL",
    detail && round && "DETAIL_ROUND",
    detail && flat && "DETAIL_FLAT",
    detail && followsMesh && "DETAIL_REST",
    sway && "SWAY",
    bob && "BOB",
    soak && air.isOpen && "SOAK",
    beneath && "BENEATH",
    leaf && "LEAF",
    glow && "GLOW",
    fade && `FADE vec2(${fade[0].toFixed(1)}, ${fade[1].toFixed(1)})`,
  ]
    .filter(Boolean)
    .map((d) => `#define ${d}\n`)
    .join("");
  const detailUniforms = detail && {
    uDetail: { value: detail.map },
    uDetailNormal: { value: detail.normalMap },
    uDetailMean: { value: detail.mean },
    uDetailScale: { value: 1 / detail.size },
    uDetailStrength: { value: strength },
  };
  material.customProgramCacheKey = () => `surface:${air.isOpen}:${defines}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surface, detailUniforms, glow && { uGlow: glow });
    if (soak) shader.uniforms.uSoak = soak;
    if (beneath) shader.uniforms.uBeneath = beneath;
    addAir(shader, "vSurfacePos");
    addFirelight(shader, "vSurfacePos", "normalize(vSurfaceNormal)");
    addWeather(shader, "vSurfacePos", "vSurfaceNormal", "#include <normal_fragment_maps>");
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `${defines}#include <common>
        varying vec3 vSurfacePos;
        varying vec3 vSurfaceNormal;
        varying vec3 vDetailPos;
        varying vec3 vDetailNormal;
        varying float vHome;
        uniform float uTime;
        uniform vec3 uEye;
        #ifdef BOB
          uniform vec4 uDeep;
        #endif
        #ifdef SOAK
          varying float vTall;
        #endif
        #ifdef BENEATH
          uniform float uBeneath;
        #endif
        #ifdef SWAY
          attribute float sway;
        #endif`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef SOAK
          vTall = position.y;
        #endif
        #if defined(USE_INSTANCING) && defined(BOB)
        {
          vec3 moored = instanceMatrix[3].xyz;
          float afloat = step(0.001, abs(uDeep.z)) * (1.0 - smoothstep(0.08, 0.25, abs(moored.y - uDeep.x)));
          float beat = uTime + moored.x * 0.7 + moored.z * 0.4;
          transformed.y += afloat * (0.03 * sin(beat * 1.3) + position.x * 0.035 * sin(beat * 0.9 + 1.0) + position.z * 0.014 * sin(beat * 0.7));
        }
        #endif
        #ifdef SWAY
          float gust = sin(uTime * 1.3 + position.x * 0.7 + position.z * 0.5)
            + 0.4 * sin(uTime * 3.1 + position.x * 2.3 - position.z);
          transformed.y += gust * sway;
        #endif
        #if defined(USE_INSTANCING) && (defined(LEAF) || defined(FADE))
        {
          vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #ifdef LEAF
            float bend = min(0.02 * position.y * position.y, 0.035 * position.y);
            vec2 wind = vec2(sin(uTime * 1.1 + root.x * 0.13 + root.z * 0.07), sin(uTime * 0.9 + root.z * 0.11));
            transformed.xz += (wind + 0.35 * sin(uTime * 3.7 + position.zx * 2.0 + root.x)) * bend;
          #endif
          #ifdef FADE
            vec2 fadeRange = FADE;
            transformed *= 1.0 - smoothstep(fadeRange.x, fadeRange.y, distance(root.xz, uEye.xz));
          #endif
        }
        #endif`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        #ifdef BENEATH
        {
          // Least at the ankles, which are out in the open and close to the ground.
          float far = uBeneath * smoothstep(0.12, 0.34, position.y);
          vec4 behind = projectionMatrix * vec4(mvPosition.xyz + normalize(mvPosition.xyz) * far, 1.0);
          gl_Position.z = behind.z / behind.w * gl_Position.w;
        }
        #endif
        vHome = 1.0;
        #if defined(USE_INSTANCING) && defined(GLOW)
          vHome = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #endif
        vec4 surfacePos = vec4(transformed, 1.0);
        vec3 surfaceNormal = objectNormal;
        #ifdef USE_INSTANCING
          surfacePos = instanceMatrix * surfacePos;
          mat3 surfaceInst = mat3(instanceMatrix);
          surfaceNormal /= vec3(dot(surfaceInst[0], surfaceInst[0]), dot(surfaceInst[1], surfaceInst[1]), dot(surfaceInst[2], surfaceInst[2]));
          surfaceNormal = surfaceInst * surfaceNormal;
        #endif
        vSurfacePos = (modelMatrix * surfacePos).xyz;
        vSurfaceNormal = normalize(mat3(modelMatrix) * surfaceNormal);
        #ifdef DETAIL_REST
          vDetailPos = position;
          vDetailNormal = normal;
        #else
          vDetailPos = vSurfacePos;
          vDetailNormal = vSurfaceNormal;
        #endif`,
      );
    if (soak && air.isOpen)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `{
          vec3 away = normalize(vSurfacePos - cameraPosition);
          vec3 n = normalize(vSurfaceNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float edge = pow(1.0 - max(dot(-away, n), 0.0), 4.0);
          vec3 up = reflect(away, n);
          up.y = abs(up.y) + 0.05;
          outgoingLight += softSky(normalize(up), 0.0) * soaked * (0.006 + 0.07 * edge) * step(uDeep.y, 0.5);
        }
        #include <opaque_fragment>`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `${defines}#include <common>
        varying vec3 vSurfacePos;
        varying vec3 vSurfaceNormal;
        uniform sampler2D uAo;
        uniform vec4 uAoRect;
        varying float vHome;
        #ifdef SOAK
          uniform vec2 uSoak;
          varying float vTall;
          float soaked = 0.0;
        #endif
        #ifdef GLOW
          uniform float uGlow;
        #endif
        varying vec3 vDetailPos;
        varying vec3 vDetailNormal;
        #ifdef DETAIL
          uniform sampler2D uDetail;
          uniform sampler2D uDetailNormal;
          uniform vec3 uDetailMean;
          uniform float uDetailScale;
          uniform float uDetailStrength;
          vec3 detailColor = vec3(0.0);
          vec3 detailBump = vec3(0.0);
          // Explicit gradients: the projection axis can change between neighbouring pixels,
          // and automatic ones would show a seam there.
          void addDetail(vec2 uv, vec2 dx, vec2 dy, vec3 across, vec3 up, float weight) {
            if (weight < 0.01) return;
            detailColor += textureGrad(uDetail, uv, dx, dy).rgb * weight;
            #ifndef DETAIL_REST
              vec2 bump = textureGrad(uDetailNormal, uv, dx, dy).xy * 2.0 - 1.0;
              detailBump += (across * bump.x + up * bump.y) * weight;
            #endif
          }
        #endif`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        #ifdef SOAK
          // Wet cloth and hair go darker, creeping a little above the waterline.
          soaked = uSoak.y * (1.0 - smoothstep(uSoak.x - 0.02, uSoak.x + 0.1, vTall));
          float pale = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.72), vec3(0.6, 0.61, 0.6), smoothstep(0.3, 0.8, pale)), soaked);
        #endif
        #ifdef DETAIL
        {
          vec3 p = vDetailPos * uDetailScale;
          #ifdef DETAIL_FLAT
            detailColor = texture2D(uDetail, p.xz).rgb;
            detailBump.xz = texture2D(uDetailNormal, p.xz).xy * 2.0 - 1.0;
          #else
          vec3 dx = dFdx(p);
          vec3 dy = dFdy(p);
          vec3 n = abs(normalize(vDetailNormal));
          #ifdef DETAIL_ROUND
            vec3 w = pow(n, vec3(6.0));
            w /= w.x + w.y + w.z;
          #else
            vec3 w = n.y > 0.6 ? vec3(0, 1, 0) : n.x > n.z ? vec3(1, 0, 0) : vec3(0, 0, 1);
          #endif
          addDetail(p.zy, dx.zy, dy.zy, vec3(0, 0, 1), vec3(0, 1, 0), w.x);
          addDetail(p.xz, dx.xz, dy.xz, vec3(1, 0, 0), vec3(0, 0, 1), w.y);
          addDetail(p.xy, dx.xy, dy.xy, vec3(1, 0, 0), vec3(0, 1, 0), w.z);
          #endif
          vec3 variation = min(detailColor / uDetailMean, vec3(2.2));
          diffuseColor.rgb *= mix(vec3(1.0), variation, uDetailStrength);
        }
        #endif`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
        #ifdef LEAF
          normal = normalize(vNormal);
        #endif`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        #if defined(DETAIL) && !defined(DETAIL_REST)
          normal = normalize(normal + (viewMatrix * vec4(detailBump, 0.0)).xyz);
        #endif`,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
        {
          vec2 aoUv = (vSurfacePos.xz + vSurfaceNormal.xz * 0.15 - uAoRect.xy) / uAoRect.zw;
          vec2 ao = vec2(1.0);
          if (aoUv.x > 0.0 && aoUv.x < 1.0 && aoUv.y > 0.0 && aoUv.y < 1.0) ao = texture2D(uAo, aoUv).rg;
          float contact = mix(ao.r, 1.0, smoothstep(0.0, 1.6, vSurfacePos.y));
          float sky = mix(ao.g, 1.0, smoothstep(4.95, 5.05, vSurfacePos.y));
          reflectedLight.indirectDiffuse *= contact * sky;
          reflectedLight.directDiffuse *= mix(contact, 1.0, 0.5);
          #ifdef GLOW
            // Two homes in three have a lamp burning, each with its own oil.
            totalEmissiveRadiance += vec3(1.0, 0.5, 0.17) * uGlow * smoothstep(0.3, 0.42, vHome) * (0.8 + 1.6 * vHome);
          #endif
        }`,
      );
  };
  return material;
}
