import * as THREE from "three";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** A scanned material, projected onto geometry in world space (see surface.ts). */
export interface Detail {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** Average colour in linear RGB, so the scan can add variation without changing our palette. */
  mean: THREE.Vector3;
  /** Metres covered by one repeat. */
  size: number;
}

const DETAIL_SIZES = {
  brick: 1.5,
  plaster: 3,
  paving: 1.92,
  marble: 1.5,
  wood: 1.1,
  bark: 0.8,
  fabric: 0.22,
} as const;
export type DetailName = keyof typeof DETAIL_SIZES;

export interface PropPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

export interface Assets {
  details: Record<DetailName, Detail>;
  /** Kit geometry by piece, then by surface. */
  kit: Map<string, Map<string, THREE.BufferGeometry>>;
  props: Map<string, PropPart[]>;
  person: GLTF;
}

function averageColor(image: CanvasImageSource): THREE.Vector3 {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return new THREE.Vector3(0.2, 0.2, 0.2);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, 16, 16);
  const { data } = context.getImageData(0, 0, 16, 16);
  const sum = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < data.length; i += 4) {
    c.setRGB(
      (data[i] ?? 0) / 255,
      (data[i + 1] ?? 0) / 255,
      (data[i + 2] ?? 0) / 255,
      THREE.SRGBColorSpace,
    );
    sum.add(new THREE.Vector3(c.r, c.g, c.b));
  }
  return sum.divideScalar(data.length / 4).clampScalar(0.01, 1);
}

async function loadDetail(name: DetailName, anisotropy: number): Promise<Detail> {
  const loader = new THREE.TextureLoader();
  const [map, normalMap] = await Promise.all([
    loader.loadAsync(`/textures/${name}_color.webp`),
    loader.loadAsync(`/textures/${name}_normal.webp`),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    // Sharp at glancing angles, and no sparkle in the distance.
    t.anisotropy = anisotropy;
  }
  return {
    map,
    normalMap,
    mean: averageColor(map.image as CanvasImageSource),
    size: DETAIL_SIZES[name],
  };
}

export async function loadAssets(renderer: THREE.WebGLRenderer): Promise<Assets> {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const gltf = new GLTFLoader();
  const names = Object.keys(DETAIL_SIZES) as DetailName[];
  const [detailList, kitFile, propFile, person] = await Promise.all([
    Promise.all(names.map((n) => loadDetail(n, anisotropy))),
    gltf.loadAsync("/models/kit.glb"),
    gltf.loadAsync("/models/props.glb"),
    gltf.loadAsync("/models/shay.glb"),
  ]);

  const kit: Assets["kit"] = new Map();
  kitFile.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const [piece = "", surface = ""] = o.name.split("__");
    const surfaces = kit.get(piece) ?? new Map<string, THREE.BufferGeometry>();
    surfaces.set(surface, o.geometry);
    kit.set(piece, surfaces);
  });

  const props: Assets["props"] = new Map();
  for (const root of propFile.scene.children) {
    const parts: PropPart[] = [];
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) parts.push({ geometry: o.geometry, material: o.material });
    });
    props.set(root.name, parts);
  }

  const details = Object.fromEntries(
    names.map((n, i) => [n, detailList[i]]),
  ) as unknown as Assets["details"];
  return { details, kit, props, person };
}
