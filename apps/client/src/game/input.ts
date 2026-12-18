export interface MoveIntent {
  /** -1..1, positive = right */
  x: number;
  /** -1..1, positive = forward */
  z: number;
}

const FORWARD = ["KeyW", "ArrowUp"];
const BACK = ["KeyS", "ArrowDown"];
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];

const MOVE_KEYS = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT]);
export const isMoveKey = (code: string) => MOVE_KEYS.has(code);

const anyHeld = (held: ReadonlySet<string>, codes: string[]) => codes.some((c) => held.has(c));

/** Pure mapping from held keys to a normalised movement intent. */
export function moveIntentFromKeys(held: ReadonlySet<string>): MoveIntent {
  let x = Number(anyHeld(held, RIGHT)) - Number(anyHeld(held, LEFT));
  let z = Number(anyHeld(held, FORWARD)) - Number(anyHeld(held, BACK));
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  return { x, z };
}

export const isRunning = (held: ReadonlySet<string>) =>
  held.has("ShiftLeft") || held.has("ShiftRight");

export function trackHeldKeys(target: Window): ReadonlySet<string> {
  const held = new Set<string>();
  target.addEventListener("keydown", (e) => held.add(e.code));
  target.addEventListener("keyup", (e) => held.delete(e.code));
  target.addEventListener("blur", () => held.clear());
  return held;
}
