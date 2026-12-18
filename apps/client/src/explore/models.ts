import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Assets } from "../render/assets";
import { surfaceMaterial } from "../render/surface";
import { archOutline, stallAwning } from "../world/geometry";
import { ARCADE_ARCH, BLOCK_SURFACE } from "../world/layout";
import { PIECES, type PieceName, shapeOf } from "../worldgen/pieces";
import { createImpostor } from "./impostors";

/** One mesh of a piece, and the distances between which it is drawn. */
export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  from: number;
  to: number;
  casts: boolean;
  /** A picture that always faces you. */
  isFlat?: boolean;
}
type Kit = Map<string, Map<string, THREE.BufferGeometry>>;

/** Trees and rocks swap to a simple shape here; buildings drop their fine parts. */
const NEAR = 60;
const FINE = 160;
const PLANTS_END = 1250;
const BUILDINGS_END = 1500;
const SMALL_END = 170;
const TINY_END = 90;

const PLASTER = "#d9b98c";
const PALE = "#e6cca2";
const EARTH = "#d2ab7a";
const TRIM = "#b98552";
const STONE = "#cbb595";

type Range = readonly [number, number];
type BoxPart = { x: Range; y: Range; z: Range; color: string };
type KitPart = { piece: string; x?: number; y?: number; z?: number; turn?: number };
type Recipe = readonly (BoxPart | KitPart)[];
const box = (x: Range, y: Range, z: Range, color: string): BoxPart => ({ x, y, z, color });

const merlonRow = (y: number, z: number, x0: number, x1: number): KitPart[] => {
  const n = Math.round((x1 - x0) / 0.9);
  return Array.from({ length: n }, (_, i) => ({
    piece: "merlon",
    x: x0 + ((i + 0.5) * (x1 - x0)) / n,
    y,
    z,
  }));
};
const W = 1.75;
const upperFloor: Recipe = [
  box([-W, W], [5, 5.3], [-3.6, 0.45], TRIM),
  box([-W, W], [5.3, 8.4], [-4.2, -1.2], PALE),
  box([-W, W], [8.4, 8.75], [-4.2, -1.05], TRIM),
  { piece: "window", y: 6.5, z: -1.2 },
  { piece: "pane", y: 6.5, z: -1.19 },
  { piece: "cornice", y: 4.97, z: 0.3 },
  { piece: "cornice", y: 8.05, z: -1.2 },
  ...merlonRow(8.74, -1.3, -W, W),
  { piece: "window", y: 6.5, z: -4.2, turn: Math.PI },
  { piece: "pane", y: 6.5, z: -4.21, turn: Math.PI },
];
const floor = (x0: number, x1: number) => box([x0, x1], [-0.5, 0.05], [-3.6, 0.5], STONE);

/** Great-court lengths, put together from the courtyard's own kit. */
const RECIPES: Partial<Record<PieceName, { near: Recipe; far: Recipe }>> = {
  courtBay: {
    near: [
      { piece: "arcade" },
      floor(-W, W),
      box([-W, W], [-0.5, 5], [-4.2, -3.6], EARTH),
      ...upperFloor,
    ],
    far: [
      box([-W, -1.25], [0, 5], [-0.3, 0.3], PLASTER),
      box([1.25, W], [0, 5], [-0.3, 0.3], PLASTER),
      box([-1.25, 1.25], [3.6, 5], [-0.3, 0.3], PLASTER),
      box([-W, W], [-0.5, 5], [-4.2, -3.6], EARTH),
      box([-W, W], [5, 5.3], [-3.6, 0.45], TRIM),
      box([-W, W], [5.3, 8.75], [-4.2, -1.2], PALE),
    ],
  },
  courtRuin: {
    near: [
      { piece: "arcade" },
      floor(-W, W),
      box([-W, -0.6], [-0.5, 2.9], [-4.2, -3.6], EARTH),
      box([-0.6, 0.5], [-0.5, 2.25], [-4.2, -3.6], EARTH),
      box([0.5, W], [-0.5, 2.6], [-4.2, -3.6], EARTH),
      box([-W, 0.3], [5, 5.3], [-0.9, 0.45], TRIM),
      { piece: "rubble", x: 0.2, z: -2.2 },
    ],
    far: [
      box([-W, -1.25], [0, 5], [-0.3, 0.3], PLASTER),
      box([1.25, W], [0, 5], [-0.3, 0.3], PLASTER),
      box([-1.25, 1.25], [3.6, 5], [-0.3, 0.3], PLASTER),
      box([-W, W], [-0.5, 2.5], [-4.2, -3.6], EARTH),
    ],
  },
  courtFallen: {
    near: [
      floor(-W, W),
      box([-W, -1.25], [-0.5, 2.1], [-0.3, 0.3], PLASTER),
      box([1.25, W], [-0.5, 1.5], [-0.3, 0.3], PLASTER),
      box([-W, -0.2], [-0.5, 1.2], [-4.2, -3.6], EARTH),
      box([-0.2, W], [-0.5, 0.75], [-4.2, -3.6], EARTH),
      { piece: "rubble", x: -0.3, z: -1.9 },
      { piece: "rubble", x: 0.4, z: -3, turn: 2 },
    ],
    far: [
      box([-W, -1.25], [-0.5, 2.1], [-0.3, 0.3], PLASTER),
      box([1.25, W], [-0.5, 1.5], [-0.3, 0.3], PLASTER),
      box([-W, W], [-0.5, 1], [-4.2, -3.6], EARTH),
    ],
  },
  courtCorner: {
    near: [
      box([-2.2, 2.0], [-0.5, 5], [-2.2, -1.6], EARTH),
      box([-2.2, -1.6], [-0.5, 5], [-1.6, 2.0], EARTH),
      box([-1.6, 2.0], [-0.5, 0.05], [-1.6, 2.0], STONE),
      box([1.55, 2.45], [-0.5, 5], [1.55, 2.45], PLASTER),
      box([-1.6, 2.0], [5, 5.3], [-1.6, 2.0], TRIM),
      box([-2.2, 2.0], [5.3, 8.4], [-2.2, 0.8], PALE),
      box([-2.2, 0.8], [5.3, 8.4], [0.8, 2.0], PALE),
      box([-2.2, 2.0], [8.4, 8.75], [-2.2, 0.95], TRIM),
      box([-2.2, 0.95], [8.4, 8.75], [0.95, 2.0], TRIM),
      ...merlonRow(8.74, 0.7, -2.1, 2.0),
    ],
    far: [box([-2.2, 2.0], [-0.5, 8.75], [-2.2, 2.0], PALE)],
  },
  courtGate: {
    near: [
      { piece: "portal" },
      { piece: "portal", z: -4.2, turn: Math.PI },
      box([-3.5, -1.2], [-0.5, 9.2], [-4.05, -3.6], PLASTER),
      box([1.2, 3.5], [-0.5, 9.2], [-4.05, -3.6], PLASTER),
      box([-1.2, 1.2], [3, 9.2], [-4.05, -3.6], PLASTER),
      box([-3.5, -3.1], [-0.5, 9.2], [-3.6, -0.45], PLASTER),
      box([3.1, 3.5], [-0.5, 9.2], [-3.6, -0.45], PLASTER),
      box([-3.65, 3.65], [9.2, 9.55], [-4.8, 0.45], TRIM),
      box([-3.5, 3.5], [-0.5, 0.05], [-4.8, 0.5], STONE),
      { piece: "doorway", z: -3.6 },
      ...merlonRow(9.54, -4.6, -3.5, 3.5),
    ],
    far: [
      box([-3.5, -2.2], [-0.5, 9.5], [-4.65, 0.45], PLASTER),
      box([2.2, 3.5], [-0.5, 9.5], [-4.65, 0.45], PLASTER),
      box([-2.2, 2.2], [6.2, 9.5], [-4.65, 0.45], PLASTER),
    ],
  },
};

function boxGeometry({ x, y, z, color }: BoxPart) {
  const g = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]);
  g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  const c = new THREE.Color(color);
  const tints = new Float32Array(24 * 3);
  for (let i = 0; i < 24; i++) c.toArray(tints, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(tints, 3));
  return g;
}
/** Merging needs every geometry to carry the same plain attributes. */
function plain(from: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const a = from.getAttribute(name);
    const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) {
      out[i * 3] = a.getX(i);
      out[i * 3 + 1] = a.getY(i);
      out[i * 3 + 2] = a.getZ(i);
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  const index = from.getIndex();
  g.setIndex(index ? Array.from(index.array) : [...Array(g.getAttribute("position").count).keys()]);
  return g;
}

function cook(recipe: Recipe, kit: Kit) {
  const bySurface = new Map<string, THREE.BufferGeometry[]>();
  const add = (surface: string, g: THREE.BufferGeometry) => {
    const list = bySurface.get(surface) ?? [];
    list.push(g);
    bySurface.set(surface, list);
  };
  for (const part of recipe) {
    if ("color" in part) {
      add(BLOCK_SURFACE[part.color] ?? "plaster", plain(boxGeometry(part)));
      continue;
    }
    const surfaces = kit.get(part.piece);
    if (!surfaces) throw new Error(`no kit piece "${part.piece}"`);
    const m = new THREE.Matrix4()
      .makeRotationY(part.turn ?? 0)
      .setPosition(part.x ?? 0, part.y ?? 0, part.z ?? 0);
    for (const [surface, g] of surfaces) add(surface, plain(g).applyMatrix4(m));
  }
  return new Map([...bySurface].map(([s, list]) => [s, mergeGeometries(list)]));
}

/** Dark glassless opening behind a window screen. */
function paneGeometry() {
  const outline = archOutline({ ...ARCADE_ARCH, spring: 0.95 }, 0.9, 1.5, 0);
  const g = new THREE.ShapeGeometry(new THREE.Shape(outline));
  const n = g.getAttribute("position").count;
  const dark = new Float32Array(n * 3).fill(0.012);
  g.setAttribute("color", new THREE.BufferAttribute(dark, 3));
  return g;
}

/** A heap of fallen brick, made from the ruined wall's own rubble. */
function rubbleGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const s = 0.1 + ((i * 37) % 17) / 70;
    const a = i * 2.4;
    const r = 0.22 * Math.sqrt(i);
    const b = boxGeometry(
      box([-s, s], [-s * 0.6, s * 0.6], [-s * 0.8, s * 0.8], i % 3 ? PLASTER : TRIM),
    );
    b.rotateX(0.5 * Math.sin(i * 1.7));
    b.rotateY(a);
    b.translate(Math.cos(a) * r, 0.34 - r * 0.34, Math.sin(a) * r);
    parts.push(plain(b));
  }
  return mergeGeometries(parts);
}

const AWNINGS: Record<string, readonly [string, string]> = {
  stall: ["#9c3a30", "#e3d0a8"],
  blueStall: ["#2f6a6c", "#e3d0a8"],
  goldStall: ["#b8812f", "#8a3b2c"],
};

const PLANTS = new Set<string>([
  "datePalm",
  "broadleaf",
  "poplar",
  "cedar",
  "acacia",
  "deadTree",
  "shrub",
  "thorn",
  "reeds",
  "boulder",
  "slab",
  "lavaRock",
  "spire",
]);
const ROCKS = new Set<string>(["boulder", "slab", "lavaRock", "spire"]);
/** Fiddly surfaces nobody can make out from across a valley. */
const FINE_SURFACES = new Set(["wood", "rope", "metal", "stone"]);
/** Trim on a plastered building, and how far off it still shows. */
const TRIM_END: Record<string, number> = {
  wood: 150,
  brick: 150,
  cloth: 120,
  stone: 70,
  clay: 60,
  leaf: 110,
  metal: 40,
  rope: 50,
  dark: 60,
};

/** Brightness of lamplit windows, 0 by day. */
export const windowGlow = { value: 0 };

export async function loadModels(assets: Assets, renderer: THREE.WebGLRenderer) {
  const { details } = assets;
  const file = await new GLTFLoader().loadAsync("/models/world.glb");
  const kit: Kit = new Map(assets.kit);
  file.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const [piece = "", surface = ""] = o.name.split("__");
    const surfaces = kit.get(piece) ?? new Map<string, THREE.BufferGeometry>();
    surfaces.set(surface, o.geometry);
    kit.set(piece, surfaces);
  });
  kit.set("pane", new Map([["dark", paneGeometry()]]));
  for (const [name, colors] of Object.entries(AWNINGS))
    kit.get(name)?.set("cloth", stallAwning(colors)) ??
      kit.set(name, new Map([...(kit.get("stall") ?? []), ["cloth", stallAwning(colors)]]));
  const basin = kit.get("fountain") ?? new Map<string, THREE.BufferGeometry>();
  kit.set("dryFountain", basin);
  const pool = new THREE.CircleGeometry(1.74, 8, Math.PI / 8).rotateX(-Math.PI / 2);
  kit.set("fountain", new Map([...basin, ["pool", pool.translate(0, 0.45, 0)]]));
  kit.set("rubble", new Map([["brick", rubbleGeometry()]]));

  const tinted = { vertexColors: true };
  const twoSided = { vertexColors: true, side: THREE.DoubleSide };
  const stone = surfaceMaterial(tinted, { detail: details.plaster, strength: 0.9, round: true });
  const wood = surfaceMaterial(tinted, { detail: details.wood, strength: 0.75 });
  const cloth = surfaceMaterial(twoSided, { detail: details.fabric, strength: 0.6, round: true });
  const rock = surfaceMaterial(tinted, { detail: details.plaster, strength: 1, round: true });
  const materials: Record<string, THREE.Material> = {
    brick: surfaceMaterial(tinted, { detail: details.brick, strength: 0.85 }),
    plaster: surfaceMaterial(tinted, { detail: details.plaster, strength: 0.9 }),
    marble: surfaceMaterial(tinted, { detail: details.marble, strength: 1, round: true }),
    bark: surfaceMaterial(tinted, { detail: details.bark, strength: 0.6, round: true }),
    reed: surfaceMaterial(twoSided, { detail: details.bark, strength: 0.5, round: true }),
    paving: surfaceMaterial(tinted, { detail: details.paving, strength: 1, flat: true }),
    metal: surfaceMaterial(tinted),
    glow: surfaceMaterial(tinted, { glow: windowGlow }),
    dark: surfaceMaterial(twoSided),
    leaf: surfaceMaterial(twoSided, { leaf: true }),
    stone,
    clay: stone,
    wood,
    cloth,
    rope: cloth,
    pool: new THREE.MeshPhongMaterial({ color: "#1d5052", specular: "#e8d9b8", shininess: 120 }),
    rock,
  };
  const ending: readonly [number, number] = [PLANTS_END - 90, PLANTS_END - 5];
  const fading: Record<string, THREE.Material> = {
    leaf: surfaceMaterial(twoSided, { leaf: true, fade: ending }),
    bark: surfaceMaterial(tinted, { fade: ending }),
    rock: surfaceMaterial(tinted, { detail: details.plaster, strength: 1, fade: ending }),
  };
  const material = (surface: string, from = materials) => {
    const found = from[surface] ?? materials[surface];
    if (!found) throw new Error(`no material for surface "${surface}"`);
    return found;
  };

  const paving = boxGeometry(box([-W, W], [-0.3, 0.035], [-W, W], "#cfac7c"));
  kit.set("paving", new Map([["paving", paving]]));

  // Boats rock at their moorings.
  const afloat: Record<string, THREE.Material> = {
    reed: surfaceMaterial(twoSided, {
      detail: details.bark,
      strength: 0.5,
      round: true,
      bob: true,
    }),
    // Both sides: you look down into a hull as well as at it.
    wood: surfaceMaterial(twoSided, { detail: details.wood, strength: 0.75, bob: true }),
  };
  const BOATS = new Set<string>(["quffa", "skiff"]);

  const models = new Map<PieceName, Part[]>();
  for (const name of Object.keys(PIECES) as PieceName[]) {
    const recipe = RECIPES[name];
    const parts: Part[] = [];
    if (recipe) {
      for (const [s, geometry] of cook(recipe.near, kit))
        parts.push({
          geometry,
          material: material(s),
          from: 0,
          to: 110,
          casts: s !== "dark",
        });
      for (const [s, geometry] of cook(recipe.far, kit))
        parts.push({ geometry, material: material(s), from: 110, to: BUILDINGS_END, casts: false });
      models.set(name, parts);
      continue;
    }
    const near = kit.get(name);
    if (!near) throw new Error(`no model for "${name}"`);
    const far = kit.get(`${name}_far`);
    const isPlant = PLANTS.has(name);
    const shape = shapeOf(name);
    const isSmall = !isPlant && Math.max(shape.hx, shape.hz) < 2 && !shape.joins;
    const isTiny = isSmall && Math.max(shape.hx, shape.hz) < 1.2;
    const end = isPlant ? PLANTS_END : isTiny ? TINY_END : isSmall ? SMALL_END : BUILDINGS_END;
    for (const [s, geometry] of near) {
      const hasCoarse = [...near.keys()].some((k) => !FINE_SURFACES.has(k));
      const isFine = hasCoarse && FINE_SURFACES.has(s) && !isPlant;
      const trim = near.has("plaster") && !isPlant ? TRIM_END[s] : undefined;
      const to = far ? NEAR : Math.min(end, trim ?? (isFine ? FINE : end));
      const from = BOATS.has(name) ? afloat : materials;
      parts.push({ geometry, material: material(s, from), from: 0, to, casts: true });
    }
    if (isPlant && !ROCKS.has(name)) {
      const { geometry, material } = createImpostor(renderer, [...near.values()], end);
      parts.push({ geometry, material, from: NEAR, to: end, casts: false, isFlat: true });
      models.set(name, parts);
      continue;
    }
    for (const [s, geometry] of far ?? [])
      parts.push({ geometry, material: material(s, fading), from: NEAR, to: end, casts: false });
    models.set(name, parts);
  }
  const tuft = (name: string) => {
    const g = kit.get(name)?.get("leaf");
    if (!g) throw new Error(`no model for "${name}"`);
    return g;
  };
  return {
    models,
    tufts: { grass: tuft("grass"), flowers: tuft("flowers"), wheat: tuft("wheat") },
    tuftMaterial: surfaceMaterial(twoSided, { leaf: true, fade: [38, 62] }),
  };
}
export type Models = Awaited<ReturnType<typeof loadModels>>;
