import * as THREE from "three";
import { type Drift, draftOf, isSettled, launched, stepDrift } from "../game/floating";
import type { Obstacle } from "../game/obstacles";
import { pushOut } from "../game/obstacles";
import type { Waters } from "../game/swimming";
import { shapeOf, type Thing } from "../worldgen/pieces";
import { createLoner } from "./loner";
import type { Models } from "./models";

/** Beyond this nothing moves or is drawn; it waits for you to come back. */
const NEAR = 130;
interface Item {
  thing: Thing;
  now: Drift;
  before: Drift;
  isWet: boolean;
  view: ReturnType<typeof createLoner>;
}
export interface Player {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

/** Things loose in the water: floating off, bobbing or sinking. At rest they rejoin the world. */
export function createDrifting(
  scene: THREE.Scene,
  models: Models,
  watersAt: (x: number, z: number) => Waters,
  near: (x: number, z: number) => readonly Obstacle[],
  onRest: (t: Thing) => void,
  onSplash: (t: Thing, level: number) => void,
) {
  const items: Item[] = [];
  const q = new THREE.Quaternion();
  const rock = new THREE.Euler();
  const placed = (i: Item): Thing => ({
    ...i.thing,
    x: i.now.x,
    y: i.now.y,
    z: i.now.z,
    turn: i.now.turn,
  });
  const drop = (i: Item) => {
    i.view.remove();
    items.splice(items.indexOf(i), 1);
  };
  return {
    get things(): Thing[] {
      return items.map(placed);
    },
    *around(x: number, z: number, reach: number): Generator<Thing> {
      for (const i of items) if (Math.hypot(i.now.x - x, i.now.z - z) < reach) yield placed(i);
    },
    add(thing: Thing) {
      const now = launched(thing);
      const view = createLoner(scene, models, thing);
      items.push({ thing, now, before: now, isWet: false, view });
    },
    /** Lift it out again. False if it isn't one of these. */
    take(t: Thing): boolean {
      const found = items.find((i) => i.now.x === t.x && i.now.z === t.z);
      if (found) drop(found);
      return Boolean(found);
    },
    step(me: Player, dt: number) {
      for (const i of [...items]) {
        const { x, z } = i.now;
        i.before = i.now;
        if (Math.hypot(x - me.x, z - me.z) > NEAR) continue;
        const waters = watersAt(x, z);
        // Whoever swims or wades into it pushes it along.
        const shape = shapeOf(i.thing.kind);
        const radius = Math.min(shape.hx, shape.hz) * i.thing.scale;
        const dx = x - me.x;
        const dz = z - me.z;
        const d = Math.hypot(dx, dz);
        const touch = radius + 0.35 - d;
        const isLevel = me.y < i.now.y + 1 && me.y + 1.7 > i.now.y;
        const push =
          touch > 0 && isLevel ? (touch * 26 + Math.hypot(me.vx, me.vz) * 2.5) / (d || 1) : 0;
        const next = stepDrift(i.now, draftOf(i.thing), waters, [dx * push, dz * push], dt);
        const clear = pushOut(next, next.y, radius, near(next.x, next.z), 0.6);
        i.now = { ...next, ...clear };
        if (!i.isWet && i.now.y < waters.level) {
          i.isWet = true;
          onSplash(i.thing, waters.level);
        }
        if (!isSettled(i.now)) continue;
        const done = placed(i);
        drop(i);
        onRest(done);
      }
    },
    update(me: { x: number; z: number }, alpha: number, time: number) {
      for (const { thing, now, before, view } of items) {
        const isNear = Math.hypot(now.x - me.x, now.z - me.z) < NEAR;
        view.setVisible(isNear);
        if (!isNear) continue;
        const mix = (a: number, b: number) => a + (b - a) * alpha;
        const draft = draftOf(thing);
        const x = mix(before.x, now.x);
        const z = mix(before.z, now.z);
        // Small things roll more than boats do.
        const roll =
          draft === undefined || now.still > 0 ? 0 : thing.kind === "quffa" ? 0.045 : 0.2;
        const beat = time + x * 0.3;
        rock.set(
          roll * Math.sin(beat * 1.1) + (thing.kind === "jar" && roll ? 0.35 : 0),
          mix(before.turn, now.turn),
          roll * Math.sin(beat * 1.37 + 1.2),
          "YXZ",
        );
        const heave = roll ? 0.03 * Math.sin(beat * 1.6) : 0;
        view.place(x, mix(before.y, now.y) + heave, z, q.setFromEuler(rock));
      }
    },
  };
}
