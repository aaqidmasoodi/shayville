import * as THREE from "three";
import { addAir } from "../render/atmosphere";
import { addWeather } from "../render/weather";

/**
 * Stand-ins for distant trees: pictures of the detailed model from all round and from
 * above, taken once at load. Far woods keep the true shape of their trees for two
 * triangles each.
 */
const TURNS = 8;
const TILTS = [0, 0.42, 0.95];
const TILE = 160;

export interface Impostor {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export function createImpostor(
  renderer: THREE.WebGLRenderer,
  parts: readonly THREE.BufferGeometry[],
  end: number,
): Impostor {
  const bounds = new THREE.Box3();
  for (const g of parts) {
    g.computeBoundingBox();
    if (g.boundingBox) bounds.union(g.boundingBox);
  }
  bounds.min.y = Math.max(bounds.min.y, -0.1);
  const middle = bounds.getCenter(new THREE.Vector3());
  middle.x = middle.z = 0;
  const wide = Math.max(bounds.max.x, -bounds.min.x, bounds.max.z, -bounds.min.z);
  const radius = Math.hypot(wide * 0.94, (bounds.max.y - bounds.min.y) / 2) * 1.02;

  const photographer = (shader: string) =>
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `attribute vec3 color; varying vec3 vColor; varying vec3 vN;
        void main() { vColor = color; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vColor; varying vec3 vN; void main() { ${shader} }`,
    });
  // Colours are stored as square roots, which keeps dark leaves from banding.
  const colour = photographer("gl_FragColor = vec4(sqrt(clamp(vColor, 0.0, 1.0)), 1.0);");
  const normal = photographer("gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, 1.0);");

  // One copy of the tree per picture, each turned as its camera would have seen it.
  const scene = new THREE.Scene();
  const look = new THREE.Matrix4();
  const eye = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  TILTS.forEach((e, j) => {
    for (let i = 0; i < TURNS; i++) {
      const a = (i / TURNS) * Math.PI * 2;
      eye.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      look.lookAt(eye, origin, up).invert();
      const matrix = new THREE.Matrix4()
        .makeTranslation((2 * i + 1) * radius, (2 * j + 1) * radius, 0)
        .multiply(look)
        .multiply(new THREE.Matrix4().makeTranslation(0, -middle.y, 0));
      for (const g of parts) {
        const mesh = new THREE.Mesh(g, colour);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(matrix);
        mesh.frustumCulled = false;
        scene.add(mesh);
      }
    }
  });
  const camera = new THREE.OrthographicCamera(
    0,
    2 * radius * TURNS,
    2 * radius * TILTS.length,
    0,
    0.01,
    radius * 4,
  );
  camera.position.z = radius * 2;

  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  const pictures = [colour, normal].map((material) => {
    const target = new THREE.WebGLRenderTarget(TILE * TURNS, TILE * TILTS.length, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      anisotropy: 4,
      samples: 4,
    });
    for (const m of scene.children) (m as THREE.Mesh).material = material;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    return target.texture;
  });
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);
  colour.dispose();
  normal.dispose();

  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(12).fill(1), 3));
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  material.alphaToCoverage = true;
  material.customProgramCacheKey = () => "impostor";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPicture: { value: pictures[0] },
      uShape: { value: pictures[1] },
      uSize: { value: new THREE.Vector3(radius, middle.y, end) },
    });
    addAir(shader, "vAt");
    addWeather(shader, "vAt", "turned", "#include <normal_fragment_maps>");
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uSize;
        varying vec3 vAt;
        varying vec2 vPart;
        varying vec3 vTile; // Which two pictures, and how much of the second.
        varying float vRow;
        varying vec2 vSpin;`,
      )
      .replace(
        "#include <begin_vertex>",
        `float big = length(instanceMatrix[1].xyz);
        vSpin = normalize(instanceMatrix[0].xz);
        vec3 heart = (instanceMatrix * vec4(0.0, uSize.y, 0.0, 1.0)).xyz;
        vec3 see = normalize(cameraPosition - heart);
        // The eye as the tree would see it, with the tree's own turn taken away.
        vec2 own = vec2(see.x * vSpin.x + see.z * vSpin.y, -see.x * vSpin.y + see.z * vSpin.x);
        float turn = fract(atan(own.x, own.y) / 6.2831853 + 1.0) * ${TURNS}.0;
        float tilt = asin(clamp(see.y, -1.0, 1.0));
        vRow = tilt < 0.21 ? 0.0 : tilt < 0.68 ? 1.0 : 2.0;
        vTile = vec3(mod(floor(turn), ${TURNS}.0), mod(floor(turn) + 1.0, ${TURNS}.0), smoothstep(0.35, 0.65, fract(turn)));
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), see));
        vec3 over = cross(see, right);
        float fade = 1.0 - smoothstep(uSize.z * 0.86, uSize.z * 0.99, distance(cameraPosition, heart));
        vPart = position.xy * 0.5 + 0.5;
        vAt = heart + (right * position.x + over * position.y) * uSize.x * big * fade;
        vec3 transformed = vAt;`,
      )
      .replace(
        "#include <project_vertex>",
        "vec4 mvPosition = viewMatrix * vec4(vAt, 1.0); gl_Position = projectionMatrix * mvPosition;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uPicture, uShape;
        varying vec3 vAt;
        varying vec2 vPart;
        varying vec3 vTile;
        varying float vRow;
        varying vec2 vSpin;
        vec4 tile(sampler2D t, float column) {
          vec2 p = clamp(vPart, 0.01, 0.99);
          return texture2D(t, (vec2(column, vRow) + p) / vec2(${TURNS}.0, ${TILTS.length}.0));
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `vec4 seen = mix(tile(uPicture, vTile.x), tile(uPicture, vTile.y), vTile.z);
        // Empty parts are black, so dividing by the cover gives the leaves' own colour.
        vec3 leafy = seen.rgb / max(seen.a, 0.02);
        diffuseColor.rgb *= leafy * leafy;
        // Small leaves average away with distance; hold on to them so far trees don't go bald.
        float shrink = max(0.0, log2(length(fwidth(vPart)) * ${TILE}.0) + 1.0);
        diffuseColor.a = clamp(seen.a * (1.0 + 0.12 * shrink), 0.0, 1.0);`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `vec4 shape = mix(tile(uShape, vTile.x), tile(uShape, vTile.y), vTile.z);
        vec3 own = shape.xyz / max(shape.a, 0.02) * 2.0 - 1.0;
        vec3 turned = vec3(own.x * vSpin.x - own.z * vSpin.y, own.y, own.x * vSpin.y + own.z * vSpin.x);
        vec3 normal = normalize((viewMatrix * vec4(turned, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`,
      );
  };
  return { geometry, material };
}
