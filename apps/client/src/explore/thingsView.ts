import * as THREE from "three";
import { type Edits, edited, idOf, putDown, takeAway } from "../game/holding";
import { type Obstacle, obstacle } from "../game/obstacles";
import type { Fire } from "../render/fire";
import { type PieceName, solidsOf, type Thing } from "../worldgen/pieces";
import type { Grower } from "./grower";
import type { Models, Part } from "./models";
import { GROVE, type Grove, TUFT_TILE, type TuftName, type Tufts } from "./tiles";

/**
 * Draws everything that stands on the ground. All copies of one model share a single draw
 * call; which copies are in it is worked out afresh whenever the view changes.
 */
const VIEW = 1500;
/** Anything this close is always drawn, because its shadow may fall into view. */
const SHADOWED = 115;
const TUFT_VIEW = 64;
const OBSTACLE_CELL = 16;

interface Group {
  parts: Batch[];
  matrices: Float32Array;
  tints: Float32Array;
  count: number;
  end: number;
}
interface Square {
  /** As generated, before anyone moved anything. */
  things: readonly Thing[];
  fires: Fire[];
  /** Takes its solid things out of the world again. */
  clear(): void;
  sphere: THREE.Sphere;
  groups: Group[];
}

class Batch {
  mesh: THREE.InstancedMesh;
  count = 0;
  private room = 64;

  constructor(
    readonly part: Part,
    private readonly scene: THREE.Scene,
    private readonly onMesh: (m: THREE.InstancedMesh, isNew: boolean) => void,
  ) {
    this.mesh = this.make();
  }
  private make() {
    const { geometry, material, casts } = this.part;
    const mesh = new THREE.InstancedMesh(geometry, material, this.room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // Copies are chosen one by one below.
    mesh.castShadow = casts;
    mesh.receiveShadow = !this.part.isFlat;
    mesh.matrixAutoUpdate = false;
    mesh.count = 0;
    this.scene.add(mesh);
    if (casts) this.onMesh(mesh, true);
    return mesh;
  }
  push(g: Group, i: number) {
    if (this.count === this.room) this.grow();
    this.mesh.instanceMatrix.array.set(g.matrices.subarray(i * 16, i * 16 + 16), this.count * 16);
    this.mesh.instanceColor?.array.set(g.tints.subarray(i * 3, i * 3 + 3), this.count * 3);
    this.count++;
  }
  private grow() {
    const old = this.mesh;
    this.room *= 2;
    this.mesh = this.make();
    this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
    if (old.instanceColor) this.mesh.instanceColor?.array.set(old.instanceColor.array);
    if (this.part.casts) this.onMesh(old, false);
    this.scene.remove(old);
    old.dispose();
  }
  flush(isWarming: boolean) {
    const { instanceMatrix, instanceColor } = this.mesh;
    this.mesh.count = isWarming ? Math.max(1, this.count) : this.count;
    this.mesh.visible = this.mesh.count > 0;
    for (const [a, size] of [
      [instanceMatrix, 16],
      [instanceColor, 3],
    ] as const) {
      if (!a || !this.count) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * size);
      a.needsUpdate = true;
    }
  }
}

/** Pieces you can walk on: half width, half length, height of the planks. */
const DECKS: Partial<Record<PieceName, readonly [number, number, number]>> = {
  jetty: [1.1, 3, 0.65],
};
interface Deck {
  x: number;
  y: number;
  z: number;
  sin: number;
  cos: number;
  hx: number;
  hz: number;
}
/** Decks are few, so a plain list by position is quick enough. */
function createDecks() {
  const all = new Map<string, Deck>();
  const key = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
  return {
    add: (x: number, z: number, d: Deck) => all.set(key(x, z), d),
    remove: (x: number, z: number) => all.delete(key(x, z)),
    at(x: number, z: number) {
      let best: number | undefined;
      for (const d of all.values()) {
        const dx = x - d.x;
        const dz = z - d.z;
        if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
        const across = Math.abs(dx * d.cos - dz * d.sin);
        const along = Math.abs(dx * d.sin + dz * d.cos);
        if (across < d.hx && along < d.hz) best = Math.max(best ?? d.y, d.y);
      }
      return best;
    },
  };
}

/** Flames on a piece: where, how tall, and whether only lit at dusk. */
const FIRES: Partial<Record<PieceName, readonly [number, number, number, number, boolean]>> = {
  campfire: [0, 0.12, 0, 1.15, false],
  kiln: [0, 0.15, 2.45, 0.9, false],
  mashal: [0, 2.34, 0, 0.62, true],
  tannur: [0, 0.62, 0, 0.42, false],
  brazier: [0, 0.72, 0, 0.42, true],
};
function firesOf(t: Thing): Fire[] {
  const f = FIRES[t.kind];
  if (!f) return [];
  const [x, y, z, size, isLamp] = f;
  const sin = Math.sin(t.turn);
  const cos = Math.cos(t.turn);
  return [{ x: t.x + x * cos + z * sin, y: t.y + y, z: t.z - x * sin + z * cos, size, isLamp }];
}

/** No two houses or trees are quite the same shade; joined walls must match. */
export function tintOf({ kind, x, z, tone }: Thing): readonly [number, number, number] {
  const k = tone ?? toneAt(x, z);
  const isBuilt = kind.startsWith("court") || kind === "curtain" || kind === "paving";
  const shade = isBuilt ? 1 : 0.86 + 0.24 * (k % 1);
  return [shade * (1 + 0.05 * ((k * 7) % 1)), shade, shade * 0.98];
}
export const toneAt = (x: number, z: number) => Math.abs(Math.sin(x * 12.9 + z * 78.2)) * 43758.5;

const UP = new THREE.Vector3(0, 1, 0);

export function createThingsView(
  scene: THREE.Scene,
  { models, tufts, tuftMaterial }: Models,
  grower: Grower,
  onCaster: (mesh: THREE.Object3D, isNew: boolean) => void,
  onArrive: () => void,
  edits: Edits,
) {
  const batches = new Map<PieceName, Batch[]>();
  const all: Batch[] = [];
  for (const [kind, parts] of models) {
    const list = parts.map((p) => new Batch(p, scene, onCaster));
    batches.set(kind, list);
    all.push(...list);
  }
  const squares = new Map<string, Square | null>();
  const lawns = new Map<string, THREE.InstancedMesh[] | null>();
  const obstacles = new Map<string, Obstacle[]>();
  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  let isStale = true;
  let isWarming = false;
  let warmTuft: THREE.InstancedMesh | undefined;

  const decks = createDecks();
  const squareOf = (t: Thing) => `${Math.floor(t.x / GROVE)},${Math.floor(t.z / GROVE)}`;
  /** The things of a square as they stand now. */
  const current = (key: string, s: Pick<Square, "things">) =>
    edited(s.things, edits, (t) => squareOf(t) === key);

  function build(key: string, grown: Pick<Square, "things">): Square {
    const things = current(key, grown);
    const fires: Fire[] = [];
    const mine: [Obstacle[], Obstacle][] = [];
    const byKind = new Map<PieceName, Thing[]>();
    const bounds = new THREE.Box3();
    for (const t of things) {
      const list = byKind.get(t.kind) ?? [];
      list.push(t);
      byKind.set(t.kind, list);
      bounds.expandByPoint(at.set(t.x, t.y, t.z));
      block(t, mine);
      fires.push(...firesOf(t));
    }
    const groups = [...byKind].map(([kind, list]): Group => {
      const parts = batches.get(kind) ?? [];
      const matrices = new Float32Array(list.length * 16);
      const tints = new Float32Array(list.length * 3);
      list.forEach((t, i) => {
        q.setFromAxisAngle(UP, t.turn);
        m.compose(at.set(t.x, t.y, t.z), q, size.setScalar(t.scale)).toArray(matrices, i * 16);
        tints.set(tintOf(t), i * 3);
      });
      const end = Math.max(0, ...parts.map((b) => b.part.to));
      return { parts, matrices, tints, count: list.length, end };
    });
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    sphere.radius += 26; // The widest thing, measured from its middle.
    const clear = () => {
      for (const t of things) if (DECKS[t.kind]) decks.remove(t.x, t.z);
      for (const [list, o] of mine) list.splice(list.indexOf(o), 1);
    };
    return { things: grown.things, sphere, groups, fires, clear };
  }

  function block(t: Thing, mine: [Obstacle[], Obstacle][]) {
    const sin = Math.sin(t.turn);
    const cos = Math.cos(t.turn);
    const deck = DECKS[t.kind];
    if (deck) {
      const [hx, hz, y] = deck;
      decks.add(t.x, t.z, { ...t, y: t.y + y, sin, cos, hx, hz });
    }
    for (const s of solidsOf(t.kind)) {
      const x = t.x + (s.x * cos + s.z * sin) * t.scale;
      const z = t.z + (-s.x * sin + s.z * cos) * t.scale;
      const half = [s.hx * t.scale, s.hz * t.scale] as const;
      const o = obstacle(x, z, t.turn, half, t.y + (s.bottom ?? 0), t.y + s.top * t.scale);
      const r = Math.hypot(...half);
      for (let i = Math.floor((x - r) / OBSTACLE_CELL); i * OBSTACLE_CELL <= x + r; i++)
        for (let j = Math.floor((z - r) / OBSTACLE_CELL); j * OBSTACLE_CELL <= z + r; j++) {
          const key = `${i},${j}`;
          const list = obstacles.get(key) ?? [];
          list.push(o);
          obstacles.set(key, list);
          mine.push([list, o]);
        }
    }
  }

  function sow({ plants }: Tufts) {
    const made: THREE.InstancedMesh[] = [];
    for (const [kind, data] of Object.entries(plants) as [TuftName, Float32Array][]) {
      const n = data.length / 8;
      const mesh = new THREE.InstancedMesh(tufts[kind], tuftMaterial, n);
      const tints = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const [x = 0, y = 0, z = 0, turn = 0, scale = 1] = data.subarray(i * 8, i * 8 + 5);
        q.setFromAxisAngle(UP, turn);
        mesh.setMatrixAt(i, m.compose(at.set(x, y, z), q, size.setScalar(scale)));
        tints.set(data.subarray(i * 8 + 5, i * 8 + 8), i * 3);
      }
      mesh.instanceColor = new THREE.InstancedBufferAttribute(tints, 3);
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      made.push(mesh);
    }
    return made;
  }

  /** Ask for squares in reach, nearest first, and drop those left behind. */
  function load<T>(
    map: Map<string, T | null>,
    tile: number,
    reach: number,
    eye: THREE.Vector3,
    ask: (x: number, z: number, distance: number, key: string) => void,
    drop: (v: T) => void,
  ) {
    const near = (x: number, z: number) =>
      Math.hypot(
        Math.max(x * tile - eye.x, 0, eye.x - (x + 1) * tile),
        Math.max(z * tile - eye.z, 0, eye.z - (z + 1) * tile),
      );
    const r = Math.ceil(reach / tile);
    const cx = Math.floor(eye.x / tile);
    const cz = Math.floor(eye.z / tile);
    for (let x = cx - r; x <= cx + r; x++)
      for (let z = cz - r; z <= cz + r; z++) {
        const key = `${x},${z}`;
        const distance = near(x, z);
        if (distance > reach || map.has(key)) continue;
        map.set(key, null);
        ask(x, z, distance, key);
      }
    for (const [key, v] of map) {
      const [x = 0, z = 0] = key.split(",").map(Number);
      if (!v || near(x, z) < reach + tile) continue;
      drop(v);
      map.delete(key);
    }
  }

  /** Change what has been moved, and rebuild the squares it touches. */
  function edit(next: Edits, t: Thing) {
    edits = next;
    const id = idOf(t);
    for (const [key, s] of squares) {
      if (!s || (squareOf(t) !== key && !s.things.some((o) => idOf(o) === id))) continue;
      s.clear();
      squares.set(key, build(key, s));
    }
    isStale = true;
    onArrive();
  }

  const bands: { g: Group; i: number; d: number }[][] = [[], [], [], [], []];
  const loadedAt = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  const drawnFrom = new THREE.Matrix4();
  return {
    *fires() {
      for (const s of squares.values()) if (s?.fires.length) yield s.fires;
    },
    /** Everything standing within a few metres. */
    *around(x: number, z: number, reach: number): Generator<Thing> {
      for (const [key, s] of squares) {
        if (!s) continue;
        const { center, radius } = s.sphere;
        if (Math.hypot(center.x - x, center.z - z) > radius + reach) continue;
        for (const t of current(key, s)) if (Math.hypot(t.x - x, t.z - z) < reach) yield t;
      }
    },
    take: (t: Thing) => edit(takeAway(edits, t), t),
    put: (t: Thing) => edit(putDown(edits, t), t),
    get edits() {
      return edits;
    },
    /** Height of planks you could stand on here. */
    deckAt: (x: number, z: number) => decks.at(x, z),
    /** Solid things near a point. */
    near(x: number, z: number): readonly Obstacle[] {
      return (
        obstacles.get(`${Math.floor(x / OBSTACLE_CELL)},${Math.floor(z / OBSTACLE_CELL)}`) ?? []
      );
    },
    /** While on, one of everything is drawn, so no shader is left to build mid-walk. */
    setWarming(on: boolean) {
      isWarming = on;
      isStale = true;
      if (on) {
        // Matrices start as zeros, which draws nothing.
        warmTuft = new THREE.InstancedMesh(tufts.grass, tuftMaterial, 1);
        warmTuft.instanceMatrix.array.fill(0);
        warmTuft.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
        warmTuft.frustumCulled = false;
        warmTuft.receiveShadow = true;
        scene.add(warmTuft);
      } else if (warmTuft) {
        scene.remove(warmTuft);
        warmTuft.dispose();
      }
    },
    update(eye: THREE.Vector3, camera: THREE.Camera) {
      if (loadedAt.distanceTo(eye) > 6) {
        loadedAt.copy(eye);
        load(
          squares,
          GROVE,
          VIEW,
          eye,
          (x, z, distance, key) =>
            grower.grow<Grove>({ kind: "grove", x, z }, distance / 60, (r) => {
              squares.set(key, build(key, r));
              isStale = true;
              if (distance < SHADOWED) onArrive();
            }),
          (square) => square.clear(),
        );
        load(
          lawns,
          TUFT_TILE,
          TUFT_VIEW,
          eye,
          (x, z, distance, key) =>
            grower.grow<Tufts>({ kind: "tufts", x, z }, 1 + distance / 20, (r) => {
              lawns.set(key, sow(r));
            }),
          (meshes) => {
            for (const mesh of meshes) {
              scene.remove(mesh);
              mesh.dispose();
            }
          },
        );
      }
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (!isStale && !isWarming && view.equals(drawnFrom)) return;
      isStale = isWarming;
      drawnFrom.copy(view);
      frustum.setFromProjectionMatrix(view, camera.coordinateSystem, camera.reversedDepth);
      for (const b of all) b.count = 0;
      for (const s of squares.values()) {
        if (!s) continue;
        const { center, radius } = s.sphere;
        const away = Math.hypot(center.x - eye.x, center.z - eye.z) - radius;
        if (away > SHADOWED && !frustum.intersectsSphere(s.sphere)) continue;
        for (const g of s.groups) {
          if (away > g.end) continue;
          for (let i = 0; i < g.count; i++) {
            const dx = (g.matrices[i * 16 + 12] ?? 0) - eye.x;
            const dz = (g.matrices[i * 16 + 14] ?? 0) - eye.z;
            const d = Math.sqrt(dx * dx + dz * dz + eye.y * eye.y);
            const band = bands[d < 12 ? 0 : d < 28 ? 1 : d < 60 ? 2 : d < 130 ? 3 : 4];
            band?.push({ g, i, d });
          }
        }
      }
      // Nearest first, so what they hide costs nothing to draw.
      for (const band of bands) {
        for (const { g, i, d } of band)
          for (const b of g.parts) if (d >= b.part.from && d < b.part.to) b.push(g, i);
        band.length = 0;
      }
      for (const b of all) b.flush(isWarming);
    },
  };
}
