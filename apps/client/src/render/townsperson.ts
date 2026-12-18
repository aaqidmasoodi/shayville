import * as THREE from "three";
import { angleDelta, type PlayerState, RUN_SPEED, WALK_SPEED } from "../game/controller";
import type { Motion } from "../game/moves";
import type { Assets } from "./assets";
import { surfaceMaterial } from "./surface";

/** The height her hips turn about when she dives. */
const HIPS = 0.95;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

const WOVEN = new Set(["robe", "sash", "linen"]);

/** The player's character, blending captured idle, walk and run by actual speed. */
export function createTownsperson({ person, details }: Assets) {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  tilt.add(person.scene);
  /** How far up she is wet, and how wet. */
  const soak = { value: new THREE.Vector2(0, 0) };

  // Ground speeds of the walk, run, creep, crawl and push clips, measured when the model was built.
  let speeds = [0.94, 2.8, 0.65, 0.42, 0.29];
  person.scene.traverse((o) => {
    const exported = o.userData.speeds;
    if (Array.isArray(exported) && exported.length === 5) speeds = exported.map(Number);
    if (!(o instanceof THREE.Mesh)) return;
    const from = o.material as THREE.MeshStandardMaterial;
    const isWoven = WOVEN.has(from.name);
    o.material = surfaceMaterial(
      {
        map: from.map,
        vertexColors: !from.map,
        // The robe is open at the hem, so its inside can be seen.
        side: isWoven ? THREE.DoubleSide : THREE.FrontSide,
      },
      isWoven ? { detail: details.fabric, strength: 0.55, followsMesh: true, soak } : { soak },
    );
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // Always on screen; its bounds don't follow the skeleton.
  });

  const mixer = new THREE.AnimationMixer(person.scene);
  const clip = (name: string, only?: RegExp) => {
    const found = THREE.AnimationClip.findByName(person.animations, name);
    if (!found) throw new Error(`The character has no "${name}" animation`);
    const tracks = only ? found.tracks.filter((t) => only.test(t.name)) : found.tracks;
    const action = mixer.clipAction(new THREE.AnimationClip(name, found.duration, tracks));
    action.play();
    action.setEffectiveWeight(0);
    return { action, length: found.duration };
  };
  type Clip = ReturnType<typeof clip>;
  const [walkSpeed = 1, runSpeed = 1, creepSpeed = 1, crawlSpeed = 1, pushSpeed = 1] = speeds;
  // Metres covered by one loop: this is what keeps planted feet from sliding.
  const stepping = (name: string, speed: number) => {
    const c = clip(name);
    return { ...c, stride: speed * c.length };
  };
  const walk = stepping("walk", walkSpeed);
  const run = stepping("run", runSpeed);
  const creep = stepping("creep", creepSpeed);
  const crawl = stepping("crawl", crawlSpeed);
  const push = stepping("push", pushSpeed);
  const still = {
    stand: clip("idle"),
    crouch: clip("crouch"),
    lie: clip("lie"),
    sit: clip("kneel"),
  };
  const seat = clip("seat");
  const air = clip("air");
  const land = clip("land");
  const tread = clip("tread");
  const swim = clip("swim");
  // Only the arms, laid over whatever the rest of her is doing.
  const carry = clip("carry", /^(clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)_/);

  // Each way of holding herself fades in and out on its own, so any can turn into any other.
  type Way = "stand" | "crouch" | "lie" | "kneel" | "seat" | "air" | "land" | "push" | "swim";
  const share: Record<Way, number> = {
    stand: 1,
    crouch: 0,
    lie: 0,
    kneel: 0,
    seat: 0,
    air: 0,
    land: 0,
    push: 0,
    swim: 0,
  };
  const WAYS = Object.keys(share) as Way[];
  /** How briskly each comes in: feet leave the ground at once, lying down takes its time. */
  const PACE: Record<Way, number> = {
    stand: 7,
    crouch: 8,
    lie: 4.5,
    kneel: 5,
    seat: 5,
    air: 16,
    land: 18,
    push: 8,
    swim: 6,
  };
  const spine = ["spine_01", "spine_02", "spine_03", "head"].map((n, i) => {
    const bone = person.scene.getObjectByName(n);
    if (!bone) throw new Error(`The character has no "${n}" bone`);
    return { bone, part: [0.35, 0.35, 0.3, -0.55][i] ?? 0, rest: new THREE.Quaternion() };
  });
  const hands = ["hand_l", "hand_r"].map((n) => person.scene.getObjectByName(n));
  const turn = new THREE.Quaternion();
  const above = new THREE.Quaternion();
  const root0 = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const other = new THREE.Vector3();
  const UPRIGHT: Motion = {
    stance: "stand",
    isAloft: false,
    impact: 0,
    lean: 0,
    isSeated: false,
    grip: undefined,
    slope: 0,
    pitch: 0,
  };

  let phase = 0;
  let sway = 0;
  let lean = 0;
  let slope = 0;
  let pitch = 0;
  let shown = 0;
  let carrying = 0;
  let landing = 0;
  let isBent = false;
  let lastHeading: number | undefined;

  /** Tip the upper body sideways; the head stays nearer level, as yours would. */
  function bend(angle: number) {
    isBent = Math.abs(angle) > 0.001;
    if (!isBent) return;
    person.scene.getWorldQuaternion(root0).invert();
    for (const { bone, part, rest } of spine) {
      rest.copy(bone.quaternion);
      bone.parent?.getWorldQuaternion(above).premultiply(root0).invert();
      axis.set(0, 0, 1).applyQuaternion(above);
      bone.quaternion.premultiply(turn.setFromAxisAngle(axis, angle * part));
      bone.updateMatrixWorld(true);
    }
  }

  return {
    root,
    soak: soak.value,
    /** The point between her hands, in the world. */
    grip(out: THREE.Vector3) {
      const [left, right] = hands;
      if (!left || !right) return out;
      left.getWorldPosition(out);
      return out.add(right.getWorldPosition(other)).multiplyScalar(0.5);
    },
    /** Where her breath comes out. */
    mouth(out: THREE.Vector3) {
      const head = spine[3]?.bone;
      if (!head) return out;
      head.getWorldPosition(out);
      out.y += 0.06;
      return out.addScaledVector(root.getWorldDirection(other), 0.12);
    },
    update(state: PlayerState, dt: number, motion: Motion = UPRIGHT) {
      const speed = Math.hypot(state.vx, state.vz);
      shown = damp(shown, speed, 14, dt);
      const { stance } = motion;
      if (motion.impact > 2.5 && shown < 2.4) landing = Math.min(0.5, 0.16 + motion.impact * 0.05);
      landing = motion.isAloft ? 0 : Math.max(0, landing - dt);

      const way: Way = motion.isAloft
        ? "air"
        : landing > 0.12
          ? "land"
          : motion.grip === "drag"
            ? "push"
            : stance === "sit"
              ? motion.isSeated
                ? "seat"
                : "kneel"
              : stance;
      let total = 0;
      for (const w of WAYS) {
        share[w] = damp(share[w], w === way ? 1 : 0, PACE[way], dt);
        total += share[w];
      }
      const part = (w: Way) => share[w] / total;

      const moving = clamp01(shown / 0.9);
      const running = clamp01((shown - WALK_SPEED) / (RUN_SPEED - WALK_SPEED));
      const low = clamp01(shown / 0.4);
      const stride =
        way === "crouch"
          ? creep.stride
          : way === "lie"
            ? crawl.stride
            : way === "push"
              ? push.stride
              : walk.stride + (run.stride - walk.stride) * running;
      // Stepping back while pulling plays the same steps the other way.
      const along = state.vx * Math.sin(state.heading) + state.vz * Math.cos(state.heading);
      const way1 = way === "push" && along < 0 ? -1 : 1;
      phase = (((phase + (way1 * speed * dt) / stride) % 1) + 1) % 1;

      const weigh = (c: Clip, w: number) => c.action.setEffectiveWeight(w);
      weigh(still.stand, part("stand") * (1 - moving));
      weigh(walk, part("stand") * moving * (1 - running));
      weigh(run, part("stand") * moving * running);
      weigh(still.crouch, part("crouch") * (1 - low));
      weigh(creep, part("crouch") * low);
      weigh(still.lie, part("lie") * (1 - low));
      weigh(crawl, part("lie") * low);
      weigh(still.sit, part("kneel"));
      weigh(seat, part("seat"));
      weigh(air, part("air"));
      weigh(land, part("land"));
      weigh(push, part("push"));
      const gliding = Math.max(low, clamp01(Math.abs(pitch) * 3));
      weigh(tread, part("swim") * (1 - gliding));
      weigh(swim, part("swim") * gliding);
      carrying = damp(carrying, motion.grip === "carry" ? 1 : 0, 9, dt);
      // Weights are shared out by size, so a heavy one takes the arms over.
      weigh(carry, carrying < 0.01 ? 0 : (carrying / (1.02 - carrying)) * 1.2);

      for (const c of [still.stand, still.crouch, still.lie, still.sit, seat, air, tread])
        c.action.time = (c.action.time + dt) % c.length;
      for (const c of [walk, run, creep, crawl, push]) c.action.time = phase * c.length;
      // Harder strokes rather than longer ones.
      swim.action.time = (swim.action.time + dt * (0.6 + shown * 0.42)) % swim.length;
      carry.action.time = phase * moving * carry.length;
      land.action.time = Math.min(0.28 + (0.5 - landing) * 0.9, land.length - 0.02);
      if (isBent) for (const { bone, rest } of spine) bone.quaternion.copy(rest);
      mixer.update(0);

      const turnRate =
        angleDelta(lastHeading ?? state.heading, state.heading) / Math.max(dt, 1 / 240);
      lastHeading = state.heading;
      const wanted = Math.min(0.2, Math.max(-0.2, -turnRate * speed * 0.013));
      sway = damp(sway, wanted, 8, dt);
      lean = damp(lean, motion.lean, 8, dt);
      slope = damp(slope, stance === "lie" ? motion.slope : 0, 6, dt);
      root.position.x = state.x;
      root.position.z = state.z;
      root.rotation.y = state.heading;
      pitch = damp(pitch, stance === "swim" ? motion.pitch : 0, 4, dt);
      tilt.rotation.set(pitch - slope, 0, sway);
      tilt.position.set(0, HIPS * (1 - Math.cos(pitch)), -HIPS * Math.sin(pitch));
      bend(lean * 0.5);
    },
  };
}
