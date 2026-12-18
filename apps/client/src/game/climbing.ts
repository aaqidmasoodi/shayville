import type { PieceName, Thing } from "../worldgen/pieces";

/**
 * Climbing trees. A trunk is a line of points, (x, height, z, radius) in the tree's own frame,
 * matching the models in art/world.py. Pure.
 */
interface Trunk {
  name: string;
  line: readonly (readonly [number, number, number, number])[];
  /** How high her feet can go before there's nothing left to hold. */
  highest: number;
}
const TRUNKS: Partial<Record<PieceName, Trunk>> = {
  datePalm: {
    name: "palm",
    line: [0, 0.25, 0.5, 0.75, 1].map((s) => [0.5 * s * s, 7.2 * s - 0.4, 0, 0.27 - 0.1 * s]),
    highest: 5.2,
  },
  broadleaf: {
    name: "tree",
    line: [
      [0, -0.4, 0, 0.42],
      [0.05, 0.5, 0, 0.3],
      [0.1, 2.2, -0.1, 0.24],
      [0, 4.6, -0.1, 0.12],
    ],
    highest: 3.3,
  },
  poplar: {
    name: "poplar",
    line: [
      [0, -0.4, 0, 0.26],
      [0, 1, 0, 0.18],
      [0.1, 6, 0, 0.1],
      [0.1, 9, 0, 0.04],
    ],
    highest: 5.4,
  },
  cedar: {
    name: "cedar",
    line: [
      [0, -0.5, 0, 0.5],
      [0, 1.5, 0, 0.36],
      [0.1, 5, 0, 0.26],
      [0.15, 9.2, -0.1, 0.08],
    ],
    highest: 6,
  },
  deadTree: {
    name: "dead tree",
    line: [
      [0, -0.4, 0, 0.3],
      [0.1, 1.2, 0, 0.2],
      [0.35, 2.6, -0.1, 0.13],
      [0.2, 3.9, -0.2, 0.04],
    ],
    highest: 1.9,
  },
};
export const climbName = (kind: PieceName) => TRUNKS[kind]?.name;
/** Out of reach, or the trunk starts too far away. */
const REACH = 1.1;
/** From the bark to the middle of her body. */
const CLEAR = 0.22;
const CHEST = 0.9;
const CLIMB_SPEED = 0.8;
const DROP_SPEED = 1.5;
const AROUND_SPEED = 0.55;

export interface Climb {
  tree: Thing;
  /** Which side of the trunk she is on, as a bearing from its middle. */
  side: number;
  /** Height of her feet above the foot of the tree. */
  height: number;
}

/** The middle of a trunk, in the world, this far above its foot; and how thick it is there. */
export function trunkAt({ kind, x, z, turn, scale }: Thing, height: number) {
  const line = TRUNKS[kind]?.line ?? [];
  const h = height / scale;
  let [a] = line;
  let b = a;
  for (const p of line) {
    b = p;
    if (p[1] >= h) break;
    a = p;
  }
  if (!a || !b) return { x, z, radius: 0.2 * scale };
  const t = b === a ? 0 : Math.min(1, Math.max(0, (h - a[1]) / (b[1] - a[1])));
  const at = (k: 0 | 2 | 3) => (a[k] + (b[k] - a[k]) * t) * scale;
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  return { x: x + at(0) * cos + at(2) * sin, z: z - at(0) * sin + at(2) * cos, radius: at(3) };
}

/** The nearest tree she is facing closely enough to take hold of. */
export function treeAhead(
  me: { x: number; z: number; heading: number },
  things: Iterable<Thing>,
): Thing | undefined {
  let best: Thing | undefined;
  let least = REACH;
  for (const t of things) {
    if (!TRUNKS[t.kind]) continue;
    const c = trunkAt(t, CHEST);
    const dx = c.x - me.x;
    const dz = c.z - me.z;
    const d = Math.hypot(dx, dz);
    const gap = d - c.radius;
    const isAhead = dx * Math.sin(me.heading) + dz * Math.cos(me.heading) > d * 0.3;
    if (gap > least || !isAhead) continue;
    least = gap;
    best = t;
  }
  return best;
}

export function startClimb(tree: Thing, me: { x: number; y: number; z: number }): Climb {
  const c = trunkAt(tree, CHEST);
  const height = Math.max(0.12, me.y - tree.y + 0.12);
  return { tree, side: Math.atan2(me.x - c.x, me.z - c.z), height };
}

/** One fixed step. `up` and `around` run from -1 to 1. */
export function stepClimb(c: Climb, up: number, around: number, dt: number): Climb {
  const trunk = TRUNKS[c.tree.kind];
  const most = (trunk?.highest ?? 0) * c.tree.scale;
  const height = Math.min(most, c.height + up * (up > 0 ? CLIMB_SPEED : DROP_SPEED) * dt);
  const { radius } = trunkAt(c.tree, height + CHEST);
  return { ...c, height, side: c.side + ((around * AROUND_SPEED) / (radius + CLEAR)) * dt };
}

/** Where that puts her, facing the trunk. */
export function climbPose(c: Climb) {
  const { x, z, radius } = trunkAt(c.tree, c.height + CHEST);
  const away = radius + CLEAR;
  return {
    x: x + Math.sin(c.side) * away,
    y: c.tree.y + c.height,
    z: z + Math.cos(c.side) * away,
    heading: c.side + Math.PI,
  };
}
