import type { PlayerState } from "./controller";
import { isRunning, type MoveIntent, moveIntentFromKeys } from "./input";
import {
  type Body,
  changeStance,
  isHeld,
  jump,
  leap,
  paceOf,
  type Stance,
  type StanceKey,
  standing,
  stepBody,
  wantedStance,
} from "./stance";
import { enterWater, stepSwim, type Waters } from "./swimming";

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
  /** Nose down, in radians, while diving. */
  pitch: number;
  /** Metres a second up or down a tree. */
  climbing: number;
  /** How far through a stroke of the paddle she is, 0 to 1. */
  stroke: number;
}

/**
 * Turns keys into stances and jumps. `roomFor` says whether someone that tall fits where she is.
 */
export function createMoves(held: ReadonlySet<string>, roomFor: (height: number) => boolean) {
  let body: Body = standing(0);
  let impact = 0;
  let splash = 0;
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
    /** Let down into deep water from here, rather than dropped in. */
    lower(y: number) {
      body = { ...standing(y), stance: "swim", breath: body.breath };
    },
    /** Something else carries her from now on, until she's put down again or leaps. */
    hold(stance: "climb" | "row", y: number) {
      body = { ...standing(y), stance, breath: body.breath };
    },
    leap() {
      body = leap(body);
    },
    sit() {
      body = { ...body, stance: "sit" };
    },
    /** Returns true if the key was one of these. `isBusy`: hands full of something heavy. */
    press(code: string, isBusy = false): boolean {
      const key = KEYS[code];
      // In water these are held, to go up and down.
      if (body.stance === "swim" || isHeld(body.stance)) return code === "Space" || Boolean(key);
      if (code === "Space") {
        if (body.stance !== "stand") change("up");
        else if (!isBusy) body = jump(body);
        return true;
      }
      if (!key) return false;
      if (!isBusy) change(key);
      return true;
    },
    /** How hard she has just hit the water, or 0. Reading it uses it up. */
    takeSplash() {
      const s = splash;
      splash = 0;
      return s;
    },
    /** One fixed step. Trying to walk while sitting gets her up first. */
    step(floor: number, dt: number, waters?: Waters): { intent: MoveIntent; pace: number } {
      const before = body;
      if (isHeld(body.stance)) return { intent: moveIntentFromKeys(held), pace: 0 };
      if (waters && body.stance === "swim")
        body = stepSwim(body, waters, Number(held.has("Space")) - Number(held.has("KeyC")), dt);
      else {
        body = stepBody(body, floor, dt);
        if (waters) {
          const isWet = waters.level - waters.bed > 0.12;
          if (isWet && before.isAloft && before.y > waters.level && body.y <= waters.level)
            splash = Math.max(splash, -before.rise);
          body = enterWater(body, waters);
        }
      }
      impact = Math.max(impact, body.impact);
      const intent = moveIntentFromKeys(held);
      if (body.stance === "sit" && (intent.x || intent.z)) change("up");
      return { intent, pace: paceOf(body.stance, isRunning(held)) };
    },
    /** How she's moving now. Reading it uses up the landing. */
    motion(state: PlayerState, extra: Partial<Motion> = {}): Motion {
      const isUpright = ["stand", "crouch", "sit"].includes(body.stance);
      const isSteady = isUpright && !body.isAloft;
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
        pitch: 0,
        climbing: 0,
        stroke: 0,
        ...extra,
      };
    },
  };
}
