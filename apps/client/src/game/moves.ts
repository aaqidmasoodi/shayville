import type { PlayerState } from "./controller";
import { isRunning, type MoveIntent, moveIntentFromKeys } from "./input";
import {
  type Body,
  changeStance,
  jump,
  paceOf,
  type Stance,
  type StanceKey,
  standing,
  stepBody,
  wantedStance,
} from "./stance";

const KEYS: Readonly<Record<string, StanceKey>> = { KeyC: "crouch", KeyZ: "lie", KeyX: "sit" };

/** What the body is doing, for the animation and the camera. */
export interface Motion {
  stance: Stance;
  isAloft: boolean;
  /** Speed of a landing that has just happened, or 0. */
  impact: number;
  /** -1 leaning left, 1 leaning right. */
  lean: number;
  isSeated: boolean;
  grip: "carry" | "drag" | undefined;
  /** Rise of the ground ahead, in radians, to lie along. */
  slope: number;
}

/**
 * Turns keys into stances and jumps. `roomFor` says whether someone that tall fits where she is.
 */
export function createMoves(held: ReadonlySet<string>, roomFor: (height: number) => boolean) {
  let body: Body = standing(0);
  let impact = 0;
  const change = (key: StanceKey) => {
    body = changeStance(body, wantedStance(body.stance, key), roomFor);
  };
  return {
    get body() {
      return body;
    },
    /** Put her on her feet at this height; a long way up, she falls from it. */
    place(y: number) {
      body = standing(y);
    },
    sit() {
      body = { ...body, stance: "sit" };
    },
    /** Returns true if the key was one of these. `isBusy`: hands full of something heavy. */
    press(code: string, isBusy = false): boolean {
      const key = KEYS[code];
      if (code === "Space") {
        if (body.stance !== "stand") change("up");
        else if (!isBusy) body = jump(body);
        return true;
      }
      if (!key) return false;
      if (!isBusy) change(key);
      return true;
    },
    /** One fixed step. Trying to walk while sitting gets her up first. */
    step(floor: number, dt: number): { intent: MoveIntent; pace: number } {
      body = stepBody(body, floor, dt);
      impact = Math.max(impact, body.impact);
      const intent = moveIntentFromKeys(held);
      if (body.stance === "sit" && (intent.x || intent.z)) change("up");
      return { intent, pace: paceOf(body.stance, isRunning(held)) };
    },
    /** How she's moving now. Reading it uses up the landing. */
    motion(state: PlayerState, extra: Partial<Motion> = {}): Motion {
      const isSteady = body.stance !== "lie" && !body.isAloft;
      const lean = isSteady ? Number(held.has("KeyE")) - Number(held.has("KeyQ")) : 0;
      const isSlow = Math.hypot(state.vx, state.vz) < 2.2;
      const landed = impact;
      impact = 0;
      return {
        stance: body.stance,
        isAloft: body.isAloft,
        impact: landed,
        lean: isSlow ? lean : lean * 0.4,
        isSeated: false,
        grip: undefined,
        slope: 0,
        ...extra,
      };
    },
  };
}
