import type { PieceName, Thing } from "../worldgen/pieces";
import { shapeOf } from "../worldgen/pieces";
import { craftOf } from "./boating";

/** What can be picked up or dragged, and how heavy it is. Everything else is too big or fixed. */
interface Heft {
  name: string;
  kg: number;
  how: "carry" | "drag";
}
const HEFTS: Partial<Record<PieceName, Heft>> = {
  jar: { name: "jar", kg: 12, how: "carry" },
  sack: { name: "sack", kg: 20, how: "carry" },
  pottedPlant: { name: "potted plant", kg: 6, how: "carry" },
  baskets: { name: "baskets", kg: 5, how: "carry" },
  brazier: { name: "brazier", kg: 14, how: "carry" },
  quern: { name: "hand mill", kg: 45, how: "drag" },
  trough: { name: "trough", kg: 60, how: "drag" },
  potRack: { name: "pot rack", kg: 40, how: "drag" },
  waterStand: { name: "water stand", kg: 50, how: "drag" },
  quffa: { name: "round boat", kg: 55, how: "drag" },
  cart: { name: "cart", kg: 80, how: "drag" },
};
export const heftOf = (kind: PieceName): Heft | undefined => HEFTS[kind];
/** What a jarful of water adds, in kilograms. */
export const JARFUL = 9;
export const SEATS: ReadonlySet<PieceName> = new Set(["mudBench"]);

/** How much of your usual pace is left with this in your hands. */
export const burden = ({ kg, how }: Heft) =>
  how === "carry" ? 1 - Math.min(0.5, kg / 50) : Math.max(0.28, 0.75 - kg / 180);

interface Standpoint {
  x: number;
  z: number;
  heading: number;
}
/** How far in front of you the middle of a held thing sits. */
export const armsLength = (t: Pick<Thing, "kind" | "scale">) => {
  const { hx, hz } = shapeOf(t.kind);
  return Math.max(hx, hz) * t.scale + 0.5;
};

/** The nearest thing you could reach, preferring what's in front of you. */
export function withinReach(
  me: Standpoint,
  things: Iterable<Thing>,
  isWanted: (kind: PieceName) => boolean,
): Thing | undefined {
  let best: Thing | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (const t of things) {
    if (!isWanted(t.kind)) continue;
    const dx = t.x - me.x;
    const dz = t.z - me.z;
    const d = Math.hypot(dx, dz);
    if (d > armsLength(t) + 0.75) continue;
    const ahead = d > 0.01 ? (dx * Math.sin(me.heading) + dz * Math.cos(me.heading)) / d : 1;
    if (ahead < -0.2) continue;
    const cost = d - ahead * 0.6;
    if (cost < least) {
      least = cost;
      best = t;
    }
  }
  return best;
}

/**
 * What has been moved in a world. The generator makes the same world every time; this is
 * laid over it. Building and editing will use the same record.
 */
export interface Edits {
  removed: string[];
  added: Thing[];
}
export const idOf = (t: Thing) => `${t.kind}:${t.x.toFixed(2)},${t.z.toFixed(2)}`;

export function takeAway(e: Edits, t: Thing): Edits {
  const id = idOf(t);
  const added = e.added.filter((a) => idOf(a) !== id);
  // Something placed by hand leaves no mark; something generated has to be remembered.
  return added.length < e.added.length
    ? { ...e, added }
    : { removed: [...e.removed, id], added: e.added };
}
export const putDown = (e: Edits, t: Thing): Edits => ({ ...e, added: [...e.added, t] });

/** One square of the world with the edits applied. */
export function edited(things: readonly Thing[], e: Edits, isHere: (t: Thing) => boolean) {
  if (!e.removed.length && !e.added.length) return things;
  const gone = new Set(e.removed);
  return [...things.filter((t) => !gone.has(idOf(t))), ...e.added.filter(isHere)];
}

const isThing = (v: unknown): v is Thing => {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Record<string, unknown>;
  const isSound = ["x", "y", "z", "turn", "scale"].every((k) => Number.isFinite(t[k]));
  if (!isSound || typeof t.kind !== "string") return false;
  const kind = t.kind as PieceName;
  return heftOf(kind) !== undefined || craftOf(kind) !== undefined;
};
/** Read saved edits, dropping anything damaged. */
export function readEdits(text: string | null): Edits {
  try {
    const v = JSON.parse(text ?? "");
    return {
      removed: Array.isArray(v?.removed)
        ? v.removed.filter((s: unknown) => typeof s === "string")
        : [],
      added: Array.isArray(v?.added) ? v.added.filter(isThing) : [],
    };
  } catch {
    return { removed: [], added: [] };
  }
}
