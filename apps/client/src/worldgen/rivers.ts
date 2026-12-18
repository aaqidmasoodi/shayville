import { hash, noise, random } from "./noise";

/**
 * Rivers that behave like water. The land is covered by a loose net of points; from each,
 * rain runs to its lowest neighbour. Streams therefore join, widen on the way down and end
 * in a lake or the sea. Any stretch can be worked out on its own from the seed.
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
}
interface Node extends Slope {
  i: number;
  j: number;
  x: number;
  z: number;
}

const halfWidth = (flow: number) => Math.min(62, 5 + 5.5 * Math.sqrt(flow));

export function createRivers(seed: number, slopeAt: (x: number, z: number) => Slope) {
  const nodes = new Map<string, Node>();
  const downs = new Map<string, Node | null>();
  const flows = new Map<string, number>();
  const cells = new Map<string, Stretch[]>();

  function node(i: number, j: number): Node {
    const key = `${i},${j}`;
    let n = nodes.get(key);
    if (!n) {
      // Kept well inside its cell, so links between neighbours can't cross.
      const x = (i + 0.3 + 0.4 * random(seed, i, j)) * CELL;
      const z = (j + 0.3 + 0.4 * random(seed + 1, i, j)) * CELL;
      n = { i, j, x, z, ...slopeAt(x, z) };
      nodes.set(key, n);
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

  function down(a: Node): Node | null {
    const key = `${a.i},${a.j}`;
    const known = downs.get(key);
    if (known !== undefined) return known;
    let best: Node | null = null;
    if (a.height >= 0)
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          if ((di === 0 && dj === 0) || !linked(a, di, dj)) continue;
          const b = node(a.i + di, a.j + dj);
          if (b.height < (best?.height ?? a.height)) best = b;
        }
    downs.set(key, best);
    return best;
  }

  function flow(a: Node): number {
    const key = `${a.i},${a.j}`;
    const known = flows.get(key);
    if (known !== undefined) return known;
    let total = a.rain;
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) continue;
        const up = node(a.i + di, a.j + dj);
        if (up.height > a.height && down(up) === a) total += flow(up);
      }
    flows.set(key, total);
    return total;
  }

  function stretchFrom(a: Node): Stretch | undefined {
    if (a.height < 0) return undefined;
    const f = flow(a);
    if (f < WADI_FLOW) return undefined;
    const b = down(a);
    const from = { ax: a.x, az: a.z, la: a.height, flow: f };
    if (!b) {
      if (f < RIVER_FLOW) return undefined;
      const r = Math.min(560, 110 + 55 * Math.sqrt(f));
      return { kind: "lake", ...from, bx: a.x, bz: a.z, wa: r, wb: r, lb: a.height };
    }
    const to = { bx: b.x, bz: b.z, lb: Math.max(0, b.height) };
    if (f >= RIVER_FLOW) {
      const wb = halfWidth(b.height < 0 ? f : Math.max(f, flow(b)));
      return { kind: "river", ...from, ...to, wa: halfWidth(f), wb };
    }
    return a.rain < 0.5 ? { kind: "wadi", ...from, ...to, wa: 8, wb: 11 } : undefined;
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
          const s = stretchFrom(node(i, j));
          if (s) list.push(s);
        }
      cells.set(key, list);
    }
    return list;
  }

  return { CELL, node, down, flow, bend, near };
}
