import * as THREE from "three";
import {
  type Boat,
  type Craft,
  craftOf,
  isTipped,
  pull,
  type Strokes,
  stepBoat,
} from "../game/boating";
import type { Waters } from "../game/swimming";
import { surfaceMaterial } from "../render/surface";
import type { Thing } from "../worldgen/pieces";
import { createLoner } from "./loner";
import type { Models } from "./models";

const STROKE_SECONDS = 1.6;
/** Least water a boat floats in. */
const SHALLOWEST = 0.3;
/** How close to its side she has to be to step in. */
const REACH = 1.2;

interface Aboard {
  thing: Thing;
  craft: Craft;
  now: Boat;
  before: Boat;
  /** She may have got in facing the other end. */
  view: ReturnType<typeof createLoner>;
}

function paddleMesh() {
  const wood = new THREE.Color("#8a6846").convertSRGBToLinear();
  const shaft = new THREE.CylinderGeometry(0.017, 0.02, 1.4, 8).translate(0, -0.32, 0);
  const grip = new THREE.CapsuleGeometry(0.026, 0.09, 4, 8)
    .rotateZ(Math.PI / 2)
    .translate(0, 0.38, 0);
  const blade = new THREE.SphereGeometry(1, 12, 10).scale(0.095, 0.3, 0.014).translate(0, -1.16, 0);
  const material = surfaceMaterial({ color: wood });
  const group = new THREE.Group();
  for (const g of [shaft, grip, blade]) {
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

/** Getting into a boat, paddling it and getting out again. */
export function createRowing(
  scene: THREE.Scene,
  models: Models,
  watersAt: (x: number, z: number) => Waters,
  /** Is anything solid there: a bank of planks, a pier's legs, another boat? */
  isBlocked: (x: number, z: number, level: number) => boolean,
  effects: {
    splash(x: number, y: number, z: number, force: number): void;
    stir(x: number, z: number, strength: number): void;
    shadow(mesh: THREE.Object3D, isNew: boolean): void;
  },
) {
  let aboard: Aboard | undefined;
  let phase = 0;
  let wasPulling = false;
  let wake = 0;
  let effort = 0;
  const paddle = paddleMesh();
  paddle.visible = false;
  scene.add(paddle);
  const q = new THREE.Quaternion();
  const rock = new THREE.Euler();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const DOWN = new THREE.Vector3(0, -1, 0);
  const blade = new THREE.Vector3();

  const depthAt = (x: number, z: number) => {
    const { level, bed } = watersAt(x, z);
    return isBlocked(x, z, level) ? -1 : level - bed;
  };
  const shallowest = (craft: Craft, x: number, z: number, turn: number) => {
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);
    return Math.min(
      ...craft.hull.map(([a, b]) => depthAt(x + a * cos + b * sin, z - a * sin + b * cos)),
    );
  };
  const placed = ({ thing, now }: Aboard): Thing => ({
    ...thing,
    x: now.x,
    y: now.y,
    z: now.z,
    turn: now.turn,
  });

  return {
    get thing(): Thing | undefined {
      return aboard && placed(aboard);
    },
    get stroke() {
      return phase;
    },
    get speed() {
      return aboard ? Math.hypot(aboard.now.vx, aboard.now.vz) : 0;
    },
    /** The nearest boat afloat that she could step into. */
    near(me: { x: number; z: number }, things: Iterable<Thing>): Thing | undefined {
      let best: Thing | undefined;
      let least = REACH;
      for (const t of things) {
        const craft = craftOf(t.kind);
        if (!craft || watersAt(t.x, t.z).level - watersAt(t.x, t.z).bed < SHALLOWEST) continue;
        const sin = Math.sin(t.turn);
        const cos = Math.cos(t.turn);
        const ahead = (me.x - t.x) * sin + (me.z - t.z) * cos;
        const aside = (me.x - t.x) * cos - (me.z - t.z) * sin;
        const gap =
          t.kind === "quffa"
            ? Math.hypot(ahead, aside) - 1.25
            : Math.hypot(Math.max(0, Math.abs(ahead) - 2.8), aside) - 0.6;
        if (gap > least) continue;
        least = gap;
        best = t;
      }
      return best;
    },
    board(t: Thing, heading: number) {
      const craft = craftOf(t.kind);
      if (!craft) return;
      const isBackwards = Math.cos(heading - t.turn) < 0;
      const turn = t.kind === "quffa" ? heading : isBackwards ? t.turn + Math.PI : t.turn;
      const now: Boat = { x: t.x, y: t.y, z: t.z, vx: 0, vy: 0, vz: 0, turn, spin: 0 };
      const view = createLoner(scene, models, t);
      for (const mesh of view.meshes) effects.shadow(mesh, true);
      aboard = { thing: t, craft, now, before: now, view };
      phase = 0.5;
      effort = 0;
      effects.stir(t.x, t.z, 0.8);
    },
    /** Leaves the boat lying where it is, and says what and where that is. */
    leave(): Thing | undefined {
      if (!aboard) return undefined;
      const left = placed(aboard);
      for (const mesh of aboard.view.meshes) effects.shadow(mesh, false);
      aboard.view.remove();
      aboard = undefined;
      paddle.visible = false;
      const { level } = watersAt(left.x, left.z);
      return { ...left, y: level };
    },
    /** One fixed step. Returns where she kneels, and whether she's been thrown out. */
    step(strokes: Strokes, dt: number) {
      if (!aboard) return undefined;
      const { craft, now } = aboard;
      const isPaddling = strokes.ahead !== 0 || strokes.turn !== 0;
      // A stroke once begun is finished, then the paddle rests across her knees.
      if (isPaddling || phase < 0.5) {
        const way = strokes.ahead < 0 ? -1 : 1;
        const rate = strokes.isHurrying ? 1.4 : 1;
        phase = (((phase + (way * rate * dt) / STROKE_SECONDS) % 1) + 1) % 1;
      }
      effort += ((isPaddling ? 1 : 0) - effort) * (1 - Math.exp(-5 * dt));
      const water = watersAt(now.x, now.z);
      const depth = shallowest(craft, now.x, now.z, now.turn);
      // Aground it can still move to where it's deeper, so it never sticks fast.
      const isFree = (x: number, z: number, turn: number) => {
        const d = shallowest(craft, x, z, turn);
        return d > SHALLOWEST || (depth <= SHALLOWEST && d >= depth);
      };
      aboard.before = now;
      aboard.now = stepBoat(now, craft, strokes, phase, water, isFree, dt);
      const { x, y, z, turn } = aboard.now;
      const [right, back] = craft.seat;
      return {
        x: x - Math.sin(turn) * back - Math.cos(turn) * right,
        y: y + craft.floor,
        z: z - Math.cos(turn) * back + Math.sin(turn) * right,
        heading: turn,
        isThrown: isTipped(aboard.now, water.level),
      };
    },
    /** Draw it, and the paddle between her hands once she has been posed. */
    update(
      palms: (a: THREE.Vector3, b: THREE.Vector3) => void,
      alpha: number,
      time: number,
      dt: number,
    ) {
      if (!aboard) return;
      const { before, now, view, thing } = aboard;
      const mix = (a: number, b: number) => a + (b - a) * alpha;
      const isRound = thing.kind === "quffa";
      const work = pull(phase) * effort;
      const { level } = watersAt(now.x, now.z);
      const ahead = watersAt(now.x + Math.sin(now.turn) * 1.5, now.z + Math.cos(now.turn) * 1.5);
      const slope = Math.max(-0.5, Math.min(0.5, (level - ahead.level) / 1.5));
      rock.set(
        slope + 0.012 * Math.sin(time * 1.6) - work * 0.02,
        mix(before.turn, now.turn),
        0.02 * Math.sin(time * 1.1) - now.spin * 0.05 - work * (isRound ? 0.05 : 0.03),
        "YXZ",
      );
      view.place(
        mix(before.x, now.x),
        mix(before.y, now.y),
        mix(before.z, now.z),
        q.setFromEuler(rock),
      );

      palms(from, to);
      paddle.visible = true;
      paddle.position.copy(from).add(to).multiplyScalar(0.5);
      to.sub(from).normalize();
      paddle.quaternion.setFromUnitVectors(DOWN, to);
      blade.copy(paddle.position).addScaledVector(to, 1.25);

      const isPulling = blade.y < level + 0.05 && effort > 0.3;
      if (isPulling && !wasPulling) effects.splash(blade.x, level, blade.z, 0.16);
      if (isPulling !== wasPulling) effects.stir(blade.x, blade.z, 0.5);
      wasPulling = isPulling;
      const speed = Math.hypot(now.vx, now.vz);
      wake += dt * speed * 1.1;
      if (wake > 1) {
        wake = 0;
        const back = isRound ? 1.1 : 3.2;
        const sin = Math.sin(now.turn);
        const cos = Math.cos(now.turn);
        effects.stir(now.x - sin * back, now.z - cos * back, Math.min(0.7, speed * 0.28));
        if (!isRound && speed > 1.2)
          effects.splash(now.x + sin * 3.1, level, now.z + cos * 3.1, 0.1);
      }
    },
  };
}
