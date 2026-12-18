import * as THREE from "three";
import { angleDelta, type PlayerState } from "../game/controller";
import { armsLength, burden, heftOf, JARFUL, SEATS, withinReach } from "../game/holding";
import type { Motion } from "../game/moves";
import { shapeOf, type Thing } from "../worldgen/pieces";
import { createLoner } from "./loner";
import type { Models } from "./models";
import { toneAt } from "./thingsView";

/** Where a held thing is, in the world. */
interface Pose {
  x: number;
  y: number;
  z: number;
  turn: number;
}
interface Held {
  thing: Thing;
  how: "carry" | "drag";
  pace: number;
  from: Pose;
  /** 0 where it stood, 1 in hand. */
  lift: number;
  /** Which way it is turned, compared with her. */
  twist: number;
  /** Set while it is being put back. */
  to?: Pose;
}
interface Ground {
  around(x: number, z: number, reach: number): Iterable<Thing>;
  take(t: Thing): void;
  put(t: Thing): void;
}
const REACH = 5;
const LIFT_SECONDS = 0.35;
const UP = new THREE.Vector3(0, 1, 0);
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Picking up, carrying, dragging and putting down. While held, a thing is out of the world
 * and drawn by itself; putting it down puts it back.
 */
export function createHands(
  scene: THREE.Scene,
  models: Models,
  ground: Ground,
  /** Height to set something down on, or undefined if it won't fit there. */
  spotFor: (x: number, z: number, y: number, radius: number, thing: Thing) => number | undefined,
  /** Is there water to fill a jar from, where she stands? */
  hasWater: (x: number, z: number) => boolean,
  onShadow: (mesh: THREE.Object3D, isNew: boolean) => void,
) {
  let held: Held | undefined;
  let view: ReturnType<typeof createLoner> | undefined;
  let dip = 0;
  const q = new THREE.Quaternion();
  const at = new THREE.Vector3();
  const palm = new THREE.Vector3();

  const reachable = (me: PlayerState, wanted: (k: Thing["kind"]) => boolean) =>
    withinReach(me, ground.around(me.x, me.z, REACH), wanted);
  const canHold = (k: Thing["kind"]) => heftOf(k) !== undefined;

  function show(t: Thing) {
    view = createLoner(scene, models, t);
    for (const mesh of view.meshes) onShadow(mesh, true);
  }
  function hide() {
    for (const mesh of view?.meshes ?? []) onShadow(mesh, false);
    view?.remove();
    view = undefined;
  }
  const canFill = (me: PlayerState) =>
    held?.thing.kind === "jar" && !held.thing.full && hasWater(me.x, me.z);
  function finish() {
    if (!held) return;
    const { thing, to, from } = held;
    const { tone } = thing;
    ground.put({ ...thing, ...(to ?? from), tone: tone ?? toneAt(thing.x, thing.z) });
    hide();
    held = undefined;
  }
  const radiusOf = (t: Thing) => Math.min(shapeOf(t.kind).hx, shapeOf(t.kind).hz) * t.scale;
  const ahead = (me: PlayerState, d: number) => ({
    x: me.x + Math.sin(me.heading) * d,
    z: me.z + Math.cos(me.heading) * d,
  });

  return {
    get grip(): Motion["grip"] {
      return held && !held.to ? held.how : undefined;
    },
    get pace() {
      return held ? held.pace : 1;
    },
    get isDragging() {
      return held?.how === "drag" && !held.to;
    },
    seat: (me: PlayerState) => reachable(me, (k) => SEATS.has(k)),
    /** Bending down to lift or lower something, as an impact for the legs to take. */
    takeDip() {
      const d = dip;
      dip = 0;
      return d;
    },
    hint(me: PlayerState): string {
      if (held) {
        if (held.to) return "";
        if (canFill(me)) return "G  fill the jar";
        return held.how === "carry" ? "G  put down" : "G  let go";
      }
      const t = reachable(me, canHold);
      const heft = t && heftOf(t.kind);
      if (heft)
        return `G  ${heft.how === "carry" ? "pick up" : "drag"} the ${t.full ? "full " : ""}${heft.name}`;
      return reachable(me, (k) => SEATS.has(k)) ? "X  sit on the bench" : "";
    },
    /** Take hold of the nearest thing, or let go. Returns a message if it can't be done. */
    toggle(me: PlayerState, y: number): string | undefined {
      if (held) {
        if (held.to) return;
        if (canFill(me)) {
          held.thing = { ...held.thing, full: true };
          const heft = heftOf("jar");
          if (heft) held.pace = burden({ ...heft, kg: heft.kg + JARFUL });
          dip = 4;
          return "The jar is full";
        }
        const { thing } = held;
        const p = ahead(me, armsLength(thing));
        // A shade slimmer than while dragging, so whatever fits can also be let go.
        const floor = spotFor(p.x, p.z, y, radiusOf(thing) * 0.9, thing);
        if (floor === undefined) return "No room to put it there";
        held.to = { ...p, y: floor, turn: me.heading + held.twist };
        if (held.how === "carry") dip = 4;
        return;
      }
      const thing = reachable(me, canHold);
      const heft = thing && heftOf(thing.kind);
      if (!thing || !heft) return "Nothing to pick up here";
      const { x, z, turn } = thing;
      const bearing = Math.atan2(x - me.x, z - me.z);
      held = {
        thing: { ...thing, tone: thing.tone ?? toneAt(thing.x, thing.z) },
        how: heft.how,
        pace: burden(thing.full ? { ...heft, kg: heft.kg + JARFUL } : heft),
        from: { x, y: thing.y, z, turn },
        lift: 0,
        twist: turn - bearing,
      };
      if (heft.how === "carry") dip = 4;
      ground.take(thing);
      show(held.thing);
      return;
    },
    /** Put it back at once, wherever there's room: before flying off, say. */
    release(me: PlayerState, y: number) {
      if (!held) return;
      if (!held.to) {
        const p = ahead(me, armsLength(held.thing));
        const floor = spotFor(p.x, p.z, y, radiusOf(held.thing), held.thing);
        held.to = floor === undefined ? held.from : { ...p, y: floor, turn: me.heading };
      }
      finish();
    },
    /** One fixed step: turn to face it while taking hold. Returns the heading to keep. */
    step(me: PlayerState, dt: number): number {
      if (!held || held.to || held.lift >= 1) return me.heading;
      const { x, z } = held.from;
      const bearing = Math.atan2(x - me.x, z - me.z);
      return me.heading + angleDelta(me.heading, bearing) * (1 - Math.exp(-14 * dt));
    },
    /** Would a dragged thing fit, with her standing here? */
    fits(me: PlayerState, y: number): boolean {
      if (held?.how !== "drag" || held.to || held.lift < 1) return true;
      const p = ahead(me, armsLength(held.thing));
      return spotFor(p.x, p.z, y, radiusOf(held.thing), held.thing) !== undefined;
    },
    /** Draw what's held, after she has been posed. */
    update(me: PlayerState, y: number, grip: (out: THREE.Vector3) => THREE.Vector3, dt: number) {
      if (!held) return;
      const { thing, how, from, to } = held;
      held.lift = Math.min(1, Math.max(0, held.lift + ((to ? -1 : 1) * dt) / LIFT_SECONDS));
      const start = to ?? from;
      const tall = (shapeOf(thing.kind).top ?? 0.5) * thing.scale;
      let goal: Pose;
      if (how === "carry") {
        grip(palm);
        const p = { x: Math.sin(me.heading) * 0.1, z: Math.cos(me.heading) * 0.1 };
        goal = {
          x: palm.x + p.x,
          y: palm.y - Math.min(0.55, tall * 0.6),
          z: palm.z + p.z,
          turn: me.heading + held.twist,
        };
      } else {
        const p = ahead(me, armsLength(thing));
        const floor = spotFor(p.x, p.z, y, 0, thing) ?? y;
        goal = { ...p, y: floor, turn: me.heading + held.twist };
      }
      const k = ease(held.lift);
      at.set(
        start.x + (goal.x - start.x) * k,
        start.y + (goal.y - start.y) * k,
        start.z + (goal.z - start.z) * k,
      );
      q.setFromAxisAngle(UP, start.turn + angleDelta(start.turn, goal.turn) * k);
      view?.place(at.x, at.y, at.z, q);
      if (to && held.lift <= 0) finish();
    },
  };
}
