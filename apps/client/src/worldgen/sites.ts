import { hash, random } from "./noise";
import {
  overlaps,
  PIECES,
  type PieceName,
  rectsMeet,
  shapeOf,
  snap,
  type Thing,
  TURN,
} from "./pieces";
import type { Place, SpecialPlace } from "./places";
import { gardens, sittingTree, village } from "./village";

/**
 * What stands inside each place. A place is laid out around its own middle on ground that
 * has already been levelled, and nothing is put where it would touch something else.
 */
const TAU = Math.PI * 2;
/**
 * Every mosque faces the qibla. From Baghdad, Makkah bears 200 degrees: a little west of
 * south. The building's front is its entrance, on the opposite side from the mihrab.
 */
export const QIBLA = { x: Math.sin((200 * Math.PI) / 180), z: -Math.cos((200 * Math.PI) / 180) };
const MOSQUE_TURN = Math.atan2(-QIBLA.x, -QIBLA.z);

type Facing = "in" | "out" | "any" | number;

export interface SiteTools {
  heightAt(x: number, z: number): number;
  /** The nearest point where open water begins, and the way out onto it. */
  shoreNear(x: number, z: number, reach: number): { x: number; z: number; turn: number } | null;
  waterLevelAt(x: number, z: number): number;
}

class Layout {
  readonly things: Thing[] = [];
  private readonly claims: { x: number; z: number; turn: number; hx: number; hz: number }[] = [];
  private draws = 0;

  constructor(
    private readonly place: Place,
    private readonly seed: number,
    /** The whole site is turned, so no two of a kind line up. */
    readonly turn: number,
    private readonly tools: SiteTools,
  ) {}

  next(from = 0, to = 1) {
    return from + (to - from) * random(this.seed, this.draws++, 0);
  }
  count(from: number, to: number) {
    return Math.floor(this.next(from, to + 1));
  }

  /** Put something at a spot in the site's own frame, if it fits. */
  put(
    kind: PieceName,
    x: number,
    z: number,
    turn = 0,
    scale = 1,
    gap = 0.4,
    /** Already on a grid of its own, like the parts of a turned block of houses. */
    isExact = false,
  ): boolean {
    const sin = Math.sin(this.turn);
    const cos = Math.cos(this.turn);
    // On the building grid, which is turned with the site.
    const gx = isExact ? x : snap(x);
    const gz = isExact ? z : snap(z);
    const wx = this.place.x + gx * cos + gz * sin;
    const wz = this.place.z - gx * sin + gz * cos;
    // The qibla is exact; everything else keeps to the grid.
    const facing = kind === "mosque" ? turn : snap(turn, TURN);
    return this.putAt(kind, wx, wz, facing + this.turn, scale, gap);
  }
  /** Reserve a turned rectangle of bare ground in the site's own frame. */
  claim(x: number, z: number, turn: number, hx: number, hz: number, gap: number): boolean {
    const want = { x, z, turn, hx, hz };
    if (this.claims.some((c) => rectsMeet(c, want, gap))) return false;
    const sin = Math.sin(this.turn);
    const cos = Math.cos(this.turn);
    for (const t of this.things) {
      const dx = t.x - this.place.x;
      const dz = t.z - this.place.z;
      const s = shapeOf(t.kind);
      const there = {
        x: dx * cos - dz * sin,
        z: dx * sin + dz * cos,
        turn: t.turn - this.turn,
        hx: s.hx * t.scale,
        hz: s.hz * t.scale,
      };
      if (rectsMeet(there, want, 0.8)) return false;
    }
    this.claims.push(want);
    return true;
  }
  /** Scattered things stay out of yards that are spoken for. */
  private isClaimed(x: number, z: number) {
    return this.claims.some((c) => rectsMeet(c, { x, z, turn: 0, hx: 0.6, hz: 0.6 }, 0.2));
  }
  private putAt(kind: PieceName, x: number, z: number, turn: number, scale: number, gap: number) {
    const thing: Thing = { kind, x, y: this.tools.heightAt(x, z), z, turn, scale };
    const joins = "joins" in PIECES[kind];
    for (const t of this.things) {
      const isJoint = joins && "joins" in PIECES[t.kind];
      if (kind === "paving" || t.kind === "paving") continue;
      if (!isJoint && overlaps(t, thing, gap)) return false;
    }
    this.things.push(thing);
    return true;
  }

  /** Scatter some of a kind over a ring, trying again when a spot is taken. */
  ring(kind: PieceName, n: number, from: number, to: number, facing: Facing = "any", gap = 0.6) {
    const start = this.next(0, TAU);
    for (let i = 0; i < n; i++)
      for (let t = 0; t < 14; t++) {
        const a = start + ((i + this.next(-0.3, 0.3) + t * 0.37) / n) * TAU;
        const r = this.next(from, to);
        const turn =
          facing === "in"
            ? a + Math.PI
            : facing === "out"
              ? a
              : facing === "any"
                ? this.next(0, TAU)
                : facing;
        const sway = typeof facing === "number" ? 0 : this.next(-0.12, 0.12);
        if (this.isClaimed(Math.sin(a) * r, Math.cos(a) * r)) continue;
        if (this.put(kind, Math.sin(a) * r, Math.cos(a) * r, turn + sway, 1, gap)) break;
      }
  }

  /** Streets of houses: rings around the middle, broken by lanes so you can walk through. */
  houses(kinds: readonly PieceName[], rings: readonly number[], lanes: number) {
    const lane = this.next(0, TAU);
    for (const r of rings) {
      const slots = Math.floor((TAU * r) / 12.5);
      for (let i = 0; i < slots; i++) {
        const a = ((i + this.next(0, 0.25)) / slots) * TAU;
        const toLane = Math.abs((((a - lane) / TAU) * lanes) % 1);
        if (Math.min(toLane, 1 - toLane) * ((TAU * r) / lanes) < 4.5) continue;
        if (this.next() < 0.1) continue;
        const kind = kinds[Math.floor(this.next(0, kinds.length))] ?? "house";
        const d = r + this.next(-1, 1);
        this.put(kind, Math.sin(a) * d, Math.cos(a) * d, a + Math.PI, 1, 1.2);
      }
    }
  }

  /** A fenced yard with a gap to get in. */
  pen(x: number, z: number, sides: number) {
    const r = 1.5 / Math.tan(Math.PI / sides);
    for (let i = 1; i < sides; i++) {
      const a = (i / sides) * TAU;
      this.put("fence", x + Math.sin(a) * r, z + Math.cos(a) * r, a);
    }
  }

  /** A walled square: towers, walls, a gate in front. `half` is in 6 m lengths of wall. */
  fort(lengths: number, ruined: boolean) {
    const half = lengths * 3 + 2.5;
    for (const [x, z, a] of [
      [-1, 1, 0],
      [1, 1, 0.25],
      [1, -1, 0.5],
      [-1, -1, 0.75],
    ] as const)
      if (!ruined || this.next() < 0.7) this.put("tower", x * half, z * half, a * TAU);
    for (let side = 0; side < 4; side++) {
      const a = (side / 4) * TAU;
      for (let i = 0; i < lengths; i++) {
        const along = (i - (lengths - 1) / 2) * 6;
        const x = Math.sin(a) * half + Math.cos(a) * along;
        const z = Math.cos(a) * half - Math.sin(a) * along;
        const isGate = side === 0 && i === (lengths - 1) / 2;
        const kind = isGate ? "gate" : ruined && this.next() < 0.45 ? "ruinWall" : "curtain";
        this.put(kind, x, z, a, 1, 0);
      }
    }
    return half;
  }

  /** A great arcaded court round a fountain. `decay`: 0 cared for, 1 nearly all fallen. */
  court(baysX: number, baysZ: number, decay: number) {
    const BAY = 3.5;
    const hx = (baysX * BAY) / 2;
    const hz = (baysZ * BAY) / 2;
    this.put(decay > 0 ? "dryFountain" : "fountain", 0, 0);
    for (const [x, z, q] of [
      [-1, -1, 0],
      [-1, 1, 1],
      [1, 1, 2],
      [1, -1, 3],
    ] as const)
      this.put("courtCorner", x * (hx + 2), z * (hz + 2), (q * Math.PI) / 2, 1, 0);
    for (let i = 0; i < baysX; i++)
      for (let j = 0; j < baysZ; j++)
        if (this.next() > decay * 0.45)
          this.put("paving", -hx + BAY * (i + 0.5), -hz + BAY * (j + 0.5), 0, 1, 0);
    // Decay spreads from one spot, so walls fall in stretches rather than at random.
    const worst = this.next(0, TAU);
    const bay = (x: number, z: number, turn: number) => {
      const away = Math.abs(Math.sin((Math.atan2(x, z) - worst) / 2));
      const harm = decay * 1.5 - away + this.next(-0.15, 0.15);
      const kind = !decay || harm < 0 ? "courtBay" : harm < 0.45 ? "courtRuin" : "courtFallen";
      this.put(kind, x, z, turn, 1, 0);
    };
    for (let i = 0; i < baysX; i++) {
      const x = -hx + BAY * (i + 0.5);
      bay(x, -hz, 0);
      // The gate takes two bays in the middle of the front.
      const g = Math.floor(baysX / 2) - 1;
      if (i === g) this.put("courtGate", x + BAY / 2, hz, Math.PI, 1, 0);
      if (i !== g && i !== g + 1) bay(x, hz, Math.PI);
    }
    for (let i = 0; i < baysZ; i++) {
      const z = -hz + BAY * (i + 0.5);
      bay(-hx, z, Math.PI / 2);
      bay(hx, z, -Math.PI / 2);
    }
    const corner = Math.min(hx, hz) * 0.62;
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const)
      if (this.next() > decay) this.put("datePalm", x * corner, z * corner, this.next(0, TAU));
  }

  /** Landing stage and boats, if there is water within reach. */
  harbour(stages: number, boats: number, reach: number) {
    const { x, z } = this.place;
    const shore = this.tools.shoreNear(x, z, reach);
    if (!shore) return;
    const { turn } = shore;
    const at = (out: number, side: number) => ({
      x: shore.x + Math.sin(turn) * out + Math.cos(turn) * side,
      z: shore.z + Math.cos(turn) * out - Math.sin(turn) * side,
    });
    const level = this.tools.waterLevelAt(shore.x, shore.z);
    const float = (kind: PieceName, out: number, side: number, spin: number) => {
      const p = at(out, side);
      const isDeep = this.tools.heightAt(p.x, p.z) < level - 0.4;
      if (!isDeep && kind !== "jetty") return;
      const thing: Thing = { kind, ...p, y: level, turn: turn + spin, scale: 1 };
      const isClear = (t: Thing) =>
        (t.kind === "jetty" && kind === "jetty") || !overlaps(t, thing, 0.2);
      if (this.things.every(isClear)) this.things.push(thing);
    };
    for (let i = 0; i < stages; i++) float("jetty", 1.5 + i * 6, 0, 0);
    for (let i = 0; i < boats; i++) {
      const side = (i % 2 ? 1 : -1) * this.next(2.6, 4 + i);
      if (this.next() < 0.5) float("quffa", this.next(3, 11), side, this.next(0, TAU));
      else float("skiff", this.next(5, 11), side, this.next(-0.15, 0.15));
    }
  }
}

type Plan = (s: Layout, radius: number) => void;

const clutter: Plan = (s) => {
  s.ring("jar", s.count(3, 6), 6, 12);
  s.ring("sack", s.count(2, 5), 6, 12);
};
const ruins =
  (walls: number, columns: number): Plan =>
  (s, r) => {
    // Old streets keep their square plan even after everything has fallen.
    const n = Math.floor((r * 0.8) / 9);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        if (s.next() > walls || Math.hypot(i, j) > n + 0.3) continue;
        const turn = s.next() < 0.5 ? 0 : Math.PI / 2;
        s.put("ruinWall", i * 9 + s.next(-1, 1), j * 9 + s.next(-1, 1), turn);
      }
    for (let i = 0; i < columns; i++)
      s.put(s.next() < 0.55 ? "stump" : "column", (i - columns / 2 + 0.5) * 4.5, 4.5, 0);
    s.ring("jar", 4, 4, r * 0.6);
  };

const PLANS: Record<string, Plan> = {
  "Your first camp": (s) => {
    s.put("campfire", 0, 0);
    s.put("tent", 0, -9, 0);
    s.put("tent", -13, 1, Math.PI / 2);
    s.put("cart", 10, 3, 2.2);
    s.put("woodpile", 6, -4, 0.5);
    s.put("well", 15, -8, -1);
    clutter(s, 0);
    s.harbour(2, 4, 260);
  },
  "Market town": (s) => {
    s.put("fountain", 0, 0);
    s.ring("stall", 3, 10.5, 14, "in", 0.8);
    s.ring("blueStall", 3, 10.5, 15, "in", 0.8);
    s.ring("goldStall", 3, 10.5, 16, "in", 0.8);
    s.ring("datePalm", 5, 6, 8);
    s.ring("mashal", 6, 8.5, 9.5);
    s.ring("mashal", 10, 21, 23);
    s.ring("mashal", 14, 47, 49);
    s.put("mosque", -s.next(34, 40), -8, MOSQUE_TURN - s.turn);
    s.put("well", 24, 10, 1);
    s.ring("spiceStall", 2, 16, 20, "in", 0.8);
    s.ring("fruitStall", 2, 16, 20, "in", 0.8);
    s.ring("clothStall", 2, 16, 20, "in", 0.8);
    s.ring("copperStall", 2, 16, 20, "in", 0.8);
    village(s, { from: 24, to: 98, homes: 100, rich: 0.75 });
    gardens(s, 5, 70, 109);
    s.ring("cart", 3, 17, 23);
    s.ring("jar", 12, 9, 22);
    s.ring("sack", 10, 9, 20);
    s.ring("datePalm", 22, 24, 106);
    s.ring("haystack", 4, 90, 108);
  },
  "Farming village": (s, r) => {
    s.put("well", 0, 0);
    s.ring("mashal", 4, 5, 7);
    s.ring("mashal", 6, 23, 25);
    sittingTree(s, 6, 6);
    s.ring("trough", 1, 3, 5);
    village(s, { from: 12, to: 52, homes: 26, rich: 0.3 });
    gardens(s, 3, 30, r);
    s.ring("haystack", 5, 20, r - 3);
    s.pen(s.next(-8, 8), r - 9, 8);
    s.ring("cart", 2, 8, 24);
    s.ring("broadleaf", 8, 10, r);
    s.ring("datePalm", 8, 12, r);
    clutter(s, r);
  },
  "Date farm": (s, r) => {
    s.put("house", 0, -6, 0);
    s.put("hut", 10, -5, -0.3);
    s.put("well", 0, 5);
    s.put("cart", -8, 1, 0.8);
    for (let x = -4; x <= 4; x++)
      for (let z = -4; z <= 4; z++)
        if (Math.hypot(x * 8, z * 8) < r) s.put("datePalm", x * 8 + 4, z * 8 + 4, s.next(0, TAU));
    clutter(s, r);
  },
  "Fishing village": (s, r) => {
    s.put("campfire", 0, 0);
    s.ring("mashal", 5, 19, 22);
    s.ring("washLine", 3, 6, 9);
    village(s, { from: 9, to: 39, homes: 13, rich: 0.15 });
    s.ring("woodpile", 3, 8, 24);
    s.ring("datePalm", 6, 12, r);
    clutter(s, r);
    s.harbour(3, 7, 200);
  },
  "Merchant's court": (s) => {
    s.court(s.count(5, 8), s.count(4, 6), 0);
    s.ring("brazier", 4, 5, 7);
    s.ring("mashal", 4, 27, 33);
    s.ring("stall", 1, 6, 9, "in");
    s.ring("blueStall", 1, 6, 9, "in");
    s.ring("goldStall", 1, 6, 9, "in");
    s.ring("jar", 6, 4, 9);
    s.ring("sack", 6, 4, 9);
    s.ring("cart", 2, 28, 34);
    s.ring("datePalm", 8, 27, 35);
  },
  "Abandoned court": (s) => {
    s.court(s.count(5, 8), s.count(4, 6), s.next(0.35, 0.8));
    s.ring("stump", 3, 4, 8);
    s.ring("jar", 3, 4, 9);
    s.ring("shrub", 9, 4, 34);
    s.ring("thorn", 9, 4, 34);
    s.ring("boulder", 5, 26, 35);
  },
  "Brick kiln": (s) => {
    s.put("kiln", 0, 0);
    s.put("kiln", -13, -5, 0.4);
    s.put("hut", 12, -9, -0.8);
    s.ring("woodpile", 4, 8, 18);
    s.ring("cart", 2, 8, 18);
  },
  "Reed village": (s, r) => {
    s.put("campfire", 0, 0);
    s.ring("reedHouse", 8, 14, r - 8, "in", 1.5);
    s.ring("jar", 6, 4, 12);
    s.ring("woodpile", 3, 6, 20);
    s.harbour(2, 8, 320);
  },
  "Boat builders": (s) => {
    s.put("hut", 0, -10);
    s.put("reedHouse", -13, -2, 0.7);
    s.put("skiff", 0, 1, 1.3);
    s.put("skiff", 6, 3, 1.5);
    s.ring("quffa", 5, 8, 18);
    s.ring("woodpile", 6, 7, 22);
    s.harbour(3, 6, 260);
  },
  "Horse breeders": (s, r) => {
    s.put("house", 0, -12);
    s.put("tent", 14, -8, -0.5);
    s.pen(-14, 12, 12);
    s.pen(14, 16, 12);
    s.put("well", 0, 3);
    s.ring("haystack", 4, 24, r - 3);
    clutter(s, r);
  },
  "Herders' camp": (s) => {
    s.put("tent", 0, -6);
    s.put("campfire", 0, 2);
    s.pen(13, 4, 12);
    clutter(s, 0);
  },
  Beekeepers: (s) => {
    s.put("hut", 0, -8);
    for (let i = -2; i <= 2; i++) s.put("hives", i * 4, 4 + Math.abs(i), 0);
    s.ring("broadleaf", 3, 12, 23);
    s.ring("jar", 5, 4, 10);
  },
  Woodcutters: (s, r) => {
    s.put("hut", 0, -8);
    s.put("hut", -11, -4, 0.6);
    s.put("campfire", 0, 3);
    s.ring("woodpile", 9, 8, 24);
    s.put("cart", 8, 2, 1);
    s.ring("stump", 0, 1, r);
  },
  "Hunters' camp": (s) => {
    s.put("campfire", 0, 0);
    s.put("tent", 0, -8);
    s.ring("woodpile", 2, 5, 12);
  },
  "Overgrown ruin": (s, r) => {
    ruins(0.4, 6)(s, r);
    s.ring("broadleaf", 7, 5, r);
    s.ring("shrub", 18, 3, r);
  },
  "Buried ruin": (s, r) => {
    ruins(0.35, 4)(s, r);
    s.ring("slab", 8, 5, r);
  },
  Caravanserai: (s) => {
    const half = s.fort(5, false);
    s.put("well", 0, 0);
    s.ring("mashal", 4, 7, 9);
    for (let side = 1; side < 4; side++)
      for (let i = -1; i <= 1; i++) {
        const a = (side / 4) * TAU;
        const d = half - 3.2;
        s.put(
          "gallery",
          Math.sin(a) * d + Math.cos(a) * i * 6,
          Math.cos(a) * d - Math.sin(a) * i * 6,
          a + Math.PI,
          1,
          0,
        );
      }
    s.ring("cart", 2, 5, 9);
    s.ring("sack", 6, 4, 10);
    s.ring("jar", 5, 4, 10);
    s.ring("datePalm", 6, 30, 38);
  },
  "Bedouin camp": (s, r) => {
    s.put("campfire", 0, 0);
    s.ring("tent", 5, 14, r - 9, "in", 1.5);
    s.ring("jar", 6, 4, 10);
    s.ring("sack", 5, 4, 10);
  },
  "Wrecked caravan": (s) => {
    s.put("wreck", 0, 0);
    s.ring("wreck", 2, 8, 15);
    s.ring("jar", 6, 4, 14);
    s.ring("sack", 4, 4, 12);
  },
  "Salt works": (s) => {
    for (let i = -4; i <= 4; i++)
      for (let j = -2; j <= 3; j++) if (s.next() < 0.8) s.put("salt", i * 4, j * 4 + 8);
    s.put("hut", -8, -12);
    s.put("house", 4, -14);
    s.ring("cart", 2, 8, 22);
    s.ring("sack", 8, 6, 14);
  },
  "Old well": (s) => {
    s.put("well", 0, 0);
    s.ring("acacia", 2, 6, 12);
    s.ring("jar", 2, 2.5, 4);
  },
  Watchtower: (s) => {
    s.put("tower", 0, 0);
    s.put("campfire", 0, 7);
    s.ring("woodpile", 2, 6, 11);
  },
  "Cliff village": (s, r) => {
    s.put("campfire", 0, 0);
    s.houses(["stoneHouse", "hut", "stoneHouse"], [15, 30], 3);
    s.ring("woodpile", 4, 8, r - 5);
    clutter(s, r);
  },
  "Bandit camp": (s) => {
    s.put("campfire", 0, 0);
    s.ring("tent", 3, 11, 18, "in", 1.5);
    s.put("tower", 0, -23);
    s.ring("jar", 5, 3, 8);
    s.ring("sack", 7, 3, 9);
    s.ring("cart", 2, 6, 24);
  },
  "Glass gatherers": (s) => {
    s.put("hut", 0, -9);
    s.put("campfire", 0, 0);
    s.ring("lavaRock", 8, 8, 22);
    s.ring("sack", 4, 3, 8);
  },
  Cave: (s) => {
    s.put("caveMouth", 0, 0);
    s.ring("boulder", 6, 9, 15);
  },
  "Copper mine": (s) => {
    s.put("mineHead", 0, -12);
    s.put("stoneHouse", -14, 4, 1.2);
    s.put("campfire", 0, 4);
    s.ring("woodpile", 4, 8, 22);
    s.ring("cart", 3, 7, 22);
    s.ring("boulder", 8, 9, 28);
  },
  "Mountain village": (s, r) => {
    s.put("well", 0, 0);
    s.houses(["stoneHouse"], [15, 30], 3);
    s.ring("cedar", 4, 14, r);
    s.ring("woodpile", 5, 8, r - 5);
  },
  Oasis: (s, r) => {
    // The pool itself is dug by the ground; see pondAt in world.ts.
    s.ring("datePalm", 30, r * 0.46, r * 0.75);
    s.ring("shrub", 16, r * 0.46, r * 0.8);
    s.ring("tent", 2, r * 0.5, r * 0.7, "in", 1);
    s.ring("reeds", 12, r * 0.26, r * 0.31);
    s.ring("well", 1, r * 0.4, r * 0.6);
  },
  "The Fallen Palace": (s) => {
    s.put("greatArch", 0, -8);
    for (let i = -4; i <= 4; i++)
      for (const z of [22, 34])
        s.put(s.next() < 0.5 ? "column" : "stump", i * 7, z, s.next(0, TAU));
    s.ring("ruinWall", 14, 44, 82, "any", 2);
    s.ring("datePalm", 10, 40, 84);
    s.ring("shrub", 20, 12, 84);
  },
  "The Lost Caravan": (s) => {
    for (let i = -4; i <= 4; i++)
      s.put(i % 2 ? "cart" : "wreck", i * 8 + s.next(-2, 2), s.next(-4, 4), Math.PI / 2);
    s.ring("jar", 16, 5, 34);
    s.ring("sack", 12, 5, 34);
  },
  "The Robbers' Fort": (s) => {
    s.fort(7, true);
    s.put("campfire", 0, 0);
    s.ring("tent", 3, 10, 15, "in", 1);
    s.ring("jar", 8, 4, 17);
    s.ring("sack", 8, 4, 17);
    s.ring("boulder", 10, 34, 56);
  },
  "The Drowned Village": (s, r) => {
    s.ring("reedHouse", 9, 12, r - 10, "any", 2);
    s.ring("ruinWall", 4, 10, r - 8);
    s.ring("reeds", 70, 4, r);
    s.ring("skiff", 4, 8, r - 5);
    s.harbour(2, 4, 400);
  },
  "The Buried City": (s, r) => {
    ruins(0.5, 10)(s, r);
    s.put("tower", -r * 0.55, -r * 0.5, 0.3);
    s.ring("stump", 12, 10, r * 0.8);
  },
  "The Deep Caves": (s) => {
    s.put("caveMouth", 0, -14, 0, 1.6);
    s.ring("boulder", 12, 14, 36);
    s.put("campfire", 0, 8);
  },
  "The Silent Harbour": (s) => {
    s.houses(["house", "tallHouse", "ruinWall"], [18, 33], 3);
    s.put("tower", 0, 0);
    s.ring("woodpile", 5, 8, 46);
    s.ring("jar", 10, 6, 40);
    s.harbour(8, 9, 320);
  },
  "The Stone Forest": (s, r) => s.ring("spire", 60, 8, r, "any", 3),
  "The Grandfather Cedar": (s) => {
    s.put("cedar", 0, 0, 0, 3.4);
    s.ring("boulder", 6, 12, 26);
  },
  "The Whispering Wood": (s, r) => {
    s.ring("broadleaf", 70, 10, r, "any", 3);
    s.ring("shrub", 50, 8, r);
  },
  "The Fire Mountain": (s, r) => s.ring("lavaRock", 60, 10, r * 0.7, "any", 4),
};

/** These are landscapes rather than building sites, so their ground is left as it is. */
export const isNatural = (p: Place) =>
  "kind" in p &&
  (p as SpecialPlace).kind === "wonder" &&
  p.name !== "The Grandfather Cedar" &&
  p.name !== "The Stone Forest";

export function layOut(place: Place, worldSeed: number, tools: SiteTools): Thing[] {
  const seed = hash(worldSeed ^ 0x51ed, Math.round(place.x), Math.round(place.z));
  const turn = snap(random(seed, 77, 1) * TAU, TURN);
  const layout = new Layout(place, seed, turn, tools);
  PLANS[place.name]?.(layout, place.radius);
  return layout.things;
}
export const hasPlan = (name: string) => name in PLANS;
