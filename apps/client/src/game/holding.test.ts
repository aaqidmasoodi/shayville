import { describe, expect, it } from "vitest";
import type { Thing } from "../worldgen/pieces";
import { burden, edited, heftOf, putDown, readEdits, takeAway, withinReach } from "./holding";

const jar = (x: number, z: number): Thing => ({ kind: "jar", x, y: 0, z, turn: 0, scale: 1 });
const canHold = (k: Thing["kind"]) => heftOf(k) !== undefined;
const none = { removed: [], added: [] };
const here = () => true;

describe("reaching", () => {
  it("takes what is in front before what is beside, and nothing behind or far", () => {
    const me = { x: 0, z: 0, heading: 0 };
    const ahead = jar(0, 0.9);
    expect(withinReach(me, [jar(0.85, 0), ahead, jar(0, -0.6)], canHold)).toBe(ahead);
    expect(withinReach(me, [jar(0, -0.8), jar(0, 4)], canHold)).toBeUndefined();
    expect(withinReach(me, [{ ...jar(0, 0.5), kind: "house" }], canHold)).toBeUndefined();
  });
  it("slows you more the heavier it is", () => {
    const pace = (k: Thing["kind"]) => burden(heftOf(k) ?? { name: "", kg: 0, how: "carry" });
    expect(pace("pottedPlant")).toBeGreaterThan(pace("sack"));
    expect(pace("sack")).toBeGreaterThan(pace("cart"));
    expect(pace("cart")).toBeGreaterThan(0);
  });
});

describe("edits", () => {
  it("moves a generated thing, then moves it again without leaving copies", () => {
    const world = [jar(1, 1), jar(5, 5)];
    let e = putDown(takeAway(none, jar(1, 1)), jar(2, 2));
    expect(edited(world, e, here)).toEqual([jar(5, 5), jar(2, 2)]);
    e = putDown(takeAway(e, jar(2, 2)), jar(3, 3));
    expect(edited(world, e, here)).toEqual([jar(5, 5), jar(3, 3)]);
  });
  it("survives saving, and shrugs off damage", () => {
    const e = putDown(none, jar(2, 2));
    expect(readEdits(JSON.stringify(e))).toEqual(e);
    expect(readEdits("{oops")).toEqual(none);
    expect(readEdits(null)).toEqual(none);
    expect(readEdits('{"added":[{"kind":"jar"},{"kind":"nope","x":1}]}')).toEqual(none);
  });
});
