import { hash, noise, random } from "./noise";

/**
 * Rivers that behave like water. The land is covered by a loose net of points; from each,
 * rain runs to its lowest neighbour, and hollows spill over into the next valley. Streams
 * therefore rise at springs, join, widen on the way down and end in the sea, or in a lake
 * ringed by high ground. Only where there's hardly any rain do beds lie dry. Any stretch can be worked out on its own from the seed.
 */
const CELL = 900;
export const RIVER_FLOW = 4;
const WADI_FLOW = 2;

export interface Slope {
  height: number;
  rain: number;
}
export interface Stretch {
  kind: "river" | "wadi" | "lake";
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Half width at each end, or the radius of a lake. */
  wa: number;
  wb: number;
  /** Water level at each end. */
  la: number;
  lb: number;
  flow: number;
  /** Between these, as shares of the way, its level drops; outside it lies level with a lake. */
  levelFrom?: number;
  levelTo?: number;
  /** A waterfall on the way: how far along, 0 to 1, and how high. */
  fall?: { at: number; drop: number };
}
interface Node extends Slope {
  i: number;
  j: number;
  x: number;
  z: number;
}

/** Brooks are narrow; past the flow of a river they widen slowly. */
const halfWidth = (flow: number) =>
  flow < RIVER_FLOW ? 4 + 6 * (flow - WADI_FLOW) : Math.min(62, 5 + 5.5 * Math.sqrt(flow));
/** How far a hollow may look for a way out, in points, and how high a ridge it may cut. */
const SEARCH = 3;
const DEEPEST_CUT = 90;

export function createRivers(seed: number, slopeAt: (x: number, z: number) => Slope) {
  const lands = new Map<string, Node>();
  const nodes = new Map<string, Node>();
  const ways = new Map<string, readonly { node: Node; height: number }[]>();
  const downs = new Map<string, Node | null>();
  const flows = new Map<string, number>();
  const dries = new Map<string, boolean>();
  const cells = new Map<string, Stretch[]>();
  const keyOf = (n: { i: number; j: number }) => `${n.i},${n.j}`;

  /** A point of the land as it was before water cut into it. */
  function land(i: number, j: number): Node {
    const key = `${i},${j}`;
    let n = lands.get(key);
    if (!n) {
      // Kept well inside its cell, so links between neighbours can't cross.
      const x = (i + 0.3 + 0.4 * random(seed, i, j)) * CELL;
      const z = (j + 0.3 + 0.4 * random(seed + 1, i, j)) * CELL;
      n = { i, j, x, z, ...slopeAt(x, z) };
      lands.set(key, n);
    }
    return n;
  }

  /** Of the two diagonals in a square only one may carry water, or they would cross. */
  function linked(a: Node, di: number, dj: number) {
    if (di === 0 || dj === 0) return true;
    const isFalling = di === dj;
    const corner = hash(seed + 2, Math.min(a.i, a.i + di), Math.min(a.j, a.j + dj)) & 1;
    return isFalling === (corner === 1);
  }
  function* around(a: Node, at: (i: number, j: number) => Node) {
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        if ((di || dj) && linked(a, di, dj)) yield at(a.i + di, a.j + dj);
  }
  function isHollow(a: Node) {
    if (a.height < 0) return false;
    for (const b of around(a, land)) if (b.height < a.height) return false;
    return true;
  }

  /**
   * The way water leaves a hollow: it fills until it spills over the lowest ridge, and in time
   * cuts down through it. Gives each point on the way and the height it is cut to. Empty when
   * the ridges are too high, which leaves a lake with no outlet.
   */
  function wayOut(a: Node): readonly { node: Node; height: number }[] {
    const key = keyOf(a);
    const known = ways.get(key);
    if (known) return known;
    let way: { node: Node; height: number }[] = [];
    if (isHollow(a)) {
      interface Reach {
        node: Node;
        ridge: number;
        steps: number;
        from: Reach | undefined;
      }
      const open: Reach[] = [{ node: a, ridge: a.height, steps: 0, from: undefined }];
      const seen = new Set<Node>();
      while (open.length) {
        let k = 0;
        for (const [i, r] of open.entries()) {
          const best = open[k] as Reach;
          if (r.ridge < best.ridge || (r.ridge === best.ridge && r.steps < best.steps)) k = i;
        }
        const [here] = open.splice(k, 1) as [Reach];
        if (seen.has(here.node)) continue;
        seen.add(here.node);
        if (here.ridge - a.height > DEEPEST_CUT) break;
        if (here.node.height < a.height - 0.5) {
          const end = Math.max(0, here.node.height);
          for (let r = here.from; r; r = r.from) {
            const height = a.height + ((end - a.height) * r.steps) / here.steps;
            way = [{ node: r.node, height }, ...way];
          }
          break;
        }
        for (const n of around(here.node, land)) {
          if (Math.abs(n.i - a.i) > SEARCH || Math.abs(n.j - a.j) > SEARCH || seen.has(n)) continue;
          const ridge = Math.max(here.ridge, n.height);
          open.push({ node: n, ridge, steps: here.steps + 1, from: here });
        }
      }
    }
    ways.set(key, way);
    return way;
  }

  /**
   * A point with any cutting done. Where several ways out cross the deepest wins, and since
   * each runs downhill to its end, every point keeps somewhere lower to drain to.
   */
  function node(i: number, j: number): Node {
    const key = `${i},${j}`;
    let n = nodes.get(key);
    if (!n) {
      const before = land(i, j);
      let { height } = before;
      for (let di = -SEARCH; di <= SEARCH; di++)
        for (let dj = -SEARCH; dj <= SEARCH; dj++)
          for (const p of wayOut(land(i + di, j + dj)))
            if (p.node === before) height = Math.min(height, p.height);
      n = { ...before, height };
      nodes.set(key, n);
    }
    return n;
  }

  function down(a: Node): Node | null {
    const key = keyOf(a);
    const known = downs.get(key);
    if (known !== undefined) return known;
    let best: Node | null = null;
    if (a.height >= 0)
      for (const b of around(a, node)) if (b.height < (best?.height ?? a.height)) best = b;
    downs.set(key, best);
    return best;
  }
  function* upstream(a: Node) {
    for (const up of around(a, node)) if (up.height > a.height && down(up) === a) yield up;
  }

  function flow(a: Node): number {
    const key = keyOf(a);
    const known = flows.get(key);
    if (known !== undefined) return known;
    let total = a.rain;
    for (const up of upstream(a)) total += flow(up);
    flows.set(key, total);
    return total;
  }
  /** Too little rain to run all year. Below running water a bed never dries up again. */
  function isDry(a: Node): boolean {
    const key = keyOf(a);
    const known = dries.get(key);
    if (known !== undefined) return known;
    let dry = flow(a) < RIVER_FLOW && a.rain < 0.5;
    if (dry) for (const up of upstream(a)) if (flow(up) >= WADI_FLOW && !isDry(up)) dry = false;
    dries.set(key, dry);
    return dry;
  }
  function isSpring(a: Node) {
    for (const up of upstream(a)) if (flow(up) >= WADI_FLOW && !isDry(up)) return false;
    return true;
  }
  /** Radius of the lake at a point, or 0: hollows hold one, whether or not it spills over. */
  function lakeAt(a: Node) {
    if (a.height < 0 || !isHollow(land(a.i, a.j))) return 0;
    const f = flow(a);
    if (f < RIVER_FLOW) return 0;
    return down(a) ? Math.min(230, 80 + 34 * Math.sqrt(f)) : Math.min(420, 110 + 50 * Math.sqrt(f));
  }

  function stretchesFrom(a: Node): Stretch[] {
    const f = flow(a);
    if (a.height < 0 || f < WADI_FLOW) return [];
    const found: Stretch[] = [];
    const from = { ax: a.x, az: a.z, la: a.height, flow: f };
    const lake = lakeAt(a);
    if (lake)
      found.push({ kind: "lake", ...from, bx: a.x, bz: a.z, wa: lake, wb: lake, lb: a.height });
    const b = down(a);
    if (!b) return found;
    const to = { bx: b.x, bz: b.z, lb: Math.max(0, b.height) };
    if (isDry(a)) {
      // Out in the desert a dry bed fades away into the sand.
      const goesOn = b.height < 0 || down(b) || lakeAt(b);
      found.push({ kind: "wadi", ...from, ...to, wa: isSpring(a) ? 5 : 8, wb: goesOn ? 10 : 2 });
      return found;
    }
    const length = Math.sqrt((b.x - a.x) ** 2 + (b.z - a.z) ** 2);
    const river: Stretch = {
      kind: "river",
      ...from,
      ...to,
      // It rises as a spring, and is never narrower further down.
      wa: lake || !isSpring(a) ? halfWidth(f) : 3.5,
      wb: halfWidth(b.height < 0 ? f : Math.max(f, flow(b))),
      levelFrom: Math.min(0.4, lake / length),
      levelTo: 1 - Math.min(0.4, (b.height < 0 ? 0 : lakeAt(b)) / length),
    };
    // Where the country drops enough, some rivers take much of it in one leap.
    const descent = from.la - to.lb;
    const start = Math.max(0.34, (river.levelFrom ?? 0) + 0.08);
    const end = Math.min(0.66, (river.levelTo ?? 1) - 0.08);
    if (descent > 13 && to.lb > 18 && end > start && random(seed + 7, a.i, a.j) < 0.45)
      river.fall = {
        at: start + (end - start) * random(seed + 8, a.i, a.j),
        drop: Math.min(17, descent * 0.6),
      };
    found.push(river);
    return found;
  }

  /** Water bends: looking things up through this shift turns straight links into meanders. */
  function bend(x: number, z: number): [number, number] {
    return [
      x + 105 * noise(seed + 3, x / 560, z / 560) + 22 * noise(seed + 4, x / 170, z / 170),
      z + 105 * noise(seed + 5, x / 560, z / 560) + 22 * noise(seed + 6, x / 170, z / 170),
    ];
  }

  /** Everything wet near a point that has already been through `bend`. */
  function near(x: number, z: number): Stretch[] {
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    const key = `${ci},${cj}`;
    let list = cells.get(key);
    if (!list) {
      list = [];
      for (let i = ci - 2; i <= ci + 2; i++)
        for (let j = cj - 2; j <= cj + 2; j++) {
          list.push(...stretchesFrom(node(i, j)));
        }
      cells.set(key, list);
    }
    return list;
  }

  return { CELL, node, down, flow, bend, near };
}
