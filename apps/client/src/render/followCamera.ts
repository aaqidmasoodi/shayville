import * as THREE from "three";
import { type Box, raycastBoxes } from "../game/collision";
import type { PlayerState } from "../game/controller";
import { isMoveKey } from "../game/input";
import { createMouseFilter, edgePush } from "../game/look";

const MIN_PITCH = -0.18;
const MAX_PITCH = 1.15;
const FREE_PITCH = 1.5;
/** Turning speed while an uncaptured cursor rests at the edge, in radians a second. */
const EDGE_TURN = 2.2;

/** How far you can see from a point before something is in the way, up to a limit. */
export type Clearance = (from: THREE.Vector3, dir: THREE.Vector3, limit: number) => number;

/** Third-person camera: the mouse orbits, the wheel zooms, and it keeps clear of walls. */
export function createFollowCamera(
  element: HTMLElement,
  boxes: readonly Box[] | Clearance,
  startYaw: number,
  [near, far]: readonly [number, number] = [0.1, 260],
) {
  const camera = new THREE.PerspectiveCamera(52, 1, near, far);
  let yaw = startYaw;
  let pitch = 0.2;
  let wanted = 5.4;
  let distance = wanted;
  let started = false;
  let isFree = false;
  const focus = new THREE.Vector3(0, 1.45, 0);
  const look = new THREE.Vector3();
  let eyes = 1.45;
  let lean = 0;

  // The mouse always looks; no button needed. Browsers only let a page capture the pointer
  // after a key or click, so until then we follow the visible cursor instead.
  let released = false;
  const captured = () => document.pointerLockElement === element;
  const capture = () => {
    if (captured()) return;
    // Refused for a moment after Esc; the next key or click tries again.
    // Raw movement is steadier; browsers without it take the plain request.
    Promise.resolve(element.requestPointerLock({ unadjustedMovement: true })).catch(
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "NotSupportedError")
          Promise.resolve(element.requestPointerLock()).catch(() => {});
      },
    );
  };
  document.addEventListener("pointerlockchange", () => {
    released = !captured();
    push = 0;
  });
  // A free cursor stops at the edge of the screen. Keep turning while it rests there.
  let push = 0;
  const filter = createMouseFilter();
  document.documentElement.addEventListener("mouseleave", () => {
    push = 0;
  });
  element.addEventListener("click", capture);
  window.addEventListener("keydown", (e) => {
    if (!e.repeat && (isMoveKey(e.code) || e.code === "Space")) capture();
  });
  window.addEventListener("mousemove", (e) => {
    if (released) return; // Esc was pressed: leave the cursor alone.
    const dx = filter(e.movementX, window.innerWidth);
    push = captured() ? 0 : edgePush(e.clientX, window.innerWidth);
    const dy = Math.min(200, Math.max(-200, e.movementY));
    yaw -= dx * 0.0028;
    const [low, high] = isFree ? [-FREE_PITCH, FREE_PITCH] : [MIN_PITCH, MAX_PITCH];
    pitch = Math.min(high, Math.max(low, pitch + dy * 0.0024));
  });
  element.addEventListener("contextmenu", (e) => e.preventDefault());
  element.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      wanted = Math.min(9, Math.max(2, wanted * Math.exp(e.deltaY * 0.001)));
    },
    { passive: false },
  );

  return {
    camera,
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    /** How far the camera is from the player's head. */
    get distance() {
      return distance;
    },
    /** Look straight up and down while flying; back to orbiting, and to the player, after. */
    setFree(free: boolean) {
      isFree = free;
      started = false;
      if (!free) pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch));
    },
    /**
     * `floor`: height of the ground the player stands on. `eyeHeight` follows her stance, and
     * `leaning`, -1 left to 1 right, moves the view out to see round a corner.
     */
    update(state: PlayerState, dt: number, floor = 0, eyeHeight = 1.45, leaning = 0) {
      if (push && !released && document.hasFocus()) yaw -= push * EDGE_TURN * dt;
      const k = started ? 1 - Math.exp(-14 * dt) : 1;
      focus.x += (state.x - focus.x) * k;
      focus.z += (state.z - focus.z) * k;
      // Lowering and leaning are eased on their own, slower than following.
      const ease = 1 - Math.exp(-7 * dt);
      eyes += (eyeHeight - eyes) * ease;
      lean += (leaning - lean) * ease;
      focus.y += (floor + eyes - focus.y) * k;

      const cp = Math.cos(pitch);
      const dir = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp] as const;
      let free =
        typeof boxes === "function"
          ? boxes(focus, look.set(...dir), wanted)
          : raycastBoxes([focus.x, focus.y, focus.z], dir, wanted, boxes, 0.25);
      if (typeof boxes !== "function" && dir[1] < 0)
        free = Math.min(free, (focus.y - 0.25) / -dir[1]);
      // Snap in so walls never cover the view; ease back out.
      distance = free < distance || !started ? free : distance + (free - distance) * k * 0.35;
      started = true;
      camera.position
        .set(...dir)
        .multiplyScalar(distance)
        .add(focus);
      camera.lookAt(focus);
      if (Math.abs(lean) > 0.002) {
        const way = Math.sign(lean);
        look.set(Math.cos(yaw) * way, 0, -Math.sin(yaw) * way);
        const aside = Math.abs(lean) * 0.75;
        const room = typeof boxes === "function" ? boxes(camera.position, look, aside) : aside;
        camera.position.addScaledVector(look, Math.min(room, aside));
        camera.rotateZ(-lean * 0.07);
      }
    },
  };
}
