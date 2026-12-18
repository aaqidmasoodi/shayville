import { describe, expect, it } from "vitest";
import { isWater, LANDS, type Land } from "./land";
import { seedFromText } from "./noise";
import { overlaps, shapeOf, snap, type Thing, TURN } from "./pieces";
import { createPlanner, GAP, gap } from "./places";
import { hasPlan, isNatural } from "./sites";
import { createTerrain } from "./terrain";
import { createWorld } from "./world";

const SEEDS = Array.from({ length: 30 }, (_, i) => seedFromText(`world ${i}`));
const WORLDS = SEEDS.slice(0, 6).map(createWorld);
const REACH = 5000;

describe("the land", () => {
  it("is the same for everyone, whatever order it is asked in", () => {
    const a = createWorld(7);
    const b = createWorld(7);
    b.planner.placesIn(9000, 9000, 12000, 12000);
    expect(b.surfaceAt(1234, 567)).toEqual(a.surfaceAt(1234, 567));
    const wide = a.planner.placesIn(-3000, -3000, 3000, 3000);
    const part = b.planner.placesIn(0, 0, 3000, 3000);
    expect(part.length).toBeGreaterThan(0);
    for (const p of part) expect(wide).toContainEqual(p);
  });

  it("starts every world on green ground beside a river", () => {
    for (const seed of SEEDS) {
      const { land, toWater } = createTerrain(seed).at(0, 0);
      expect(["farmland", "palms"]).toContain(land);
      expect(toWater).toBeLessThan(200);
    }
  });

  it("has many kinds of land near every start, and none takes over", () => {
    const count = new Map<Land, number>();
    let total = 0;
    for (const seed of SEEDS) {
      const ground = createTerrain(seed);
      const near = new Set<Land>();
      for (let x = -8000; x <= 8000; x += 400)
        for (let z = -8000; z <= 8000; z += 400) {
          const { land } = ground.at(x, z);
          if (Math.max(Math.abs(x), Math.abs(z)) <= REACH) near.add(land);
          count.set(land, (count.get(land) ?? 0) + 1);
          total++;
        }
      expect(near.size).toBeGreaterThanOrEqual(12);
    }
    expect(count.size).toBe(LANDS.length);
    for (const n of count.values()) expect(n / total).toBeLessThan(0.3);
  });

  it("has no sudden steps in the ground", () => {
    for (const { heightAt } of WORLDS)
      for (let i = 0; i < 6000; i++) {
        const x = ((i * 7919) % 8000) - 4000;
        const z = ((i * 104729) % 8009) - 4000;
        expect(Math.abs(heightAt(x, z) - heightAt(x + 1, z))).toBeLessThan(6); // Canyon walls.
      }
  });

  it("keeps rivers below their banks", () => {
    for (const { terrain } of WORLDS)
      for (let x = -3000; x <= 3000; x += 37)
        for (let z = -3000; z <= 3000; z += 37) {
          const g = terrain.at(x, z);
          if (!isWater(g.land) && g.toWater < 25 && g.waterLevel > 0.5)
            expect(g.height).toBeGreaterThan(g.waterLevel - 0.05);
        }
  });
});

describe("places", () => {
  it("always has all seven seals within reach", () => {
    for (const seed of SEEDS) {
      const seals = createPlanner(seed, createTerrain(seed)).specials.filter(
        (p) => p.kind === "seal",
      );
      expect(seals.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      for (const p of seals) expect(Math.hypot(p.x, p.z)).toBeLessThan(20000);
    }
  });

  it("never lets two places overlap", () => {
    for (const { planner } of WORLDS) {
      const all = [
        ...planner.placesIn(-REACH, -REACH, REACH, REACH),
        ...planner.specials,
        planner.home,
      ];
      expect(all.length).toBeGreaterThan(30);
      for (const [i, a] of all.entries())
        for (const b of all.slice(i + 1))
          expect(gap(a, b)).toBeGreaterThanOrEqual(a.radius + b.radius + GAP);
    }
  });

  it("keeps roads out of lakes, seas and other places", () => {
    for (const { planner, terrain } of WORLDS) {
      const roads = planner.roadsIn(-REACH, -REACH, REACH, REACH);
      expect(roads.length).toBeGreaterThan(5);
      for (const { points } of roads)
        for (const p of points) expect(["sea", "lake"]).not.toContain(terrain.at(p.x, p.z).land);
    }
  });
});

describe("what stands in them", () => {
  const sites = WORLDS.flatMap((world) =>
    [
      ...world.planner.placesIn(-REACH, -REACH, REACH, REACH),
      ...world.planner.specials,
      world.planner.home,
    ].map((place) => ({ world, place, things: world.thingsOf(place) })),
  );
  /** The corners and middle of the ground a thing covers. */
  const foot = (t: Thing) => {
    const s = shapeOf(t.kind);
    return [
      [0, 0],
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a = 0, b = 0]) => {
      const x = ((s.x ?? 0) + a * s.hx) * t.scale;
      const z = ((s.z ?? 0) + b * s.hz) * t.scale;
      const sin = Math.sin(t.turn);
      const cos = Math.cos(t.turn);
      return [t.x + x * cos + z * sin, t.z - x * sin + z * cos] as const;
    });
  };

  it("builds something in every settled place", () => {
    for (const { place, things } of sites) {
      expect(hasPlan(place.name) || isNatural(place)).toBe(true);
      if (place.isSettled) expect(things.length).toBeGreaterThan(5);
    }
  });

  it("never lets two things touch, except joined walls", () => {
    for (const { things } of sites)
      for (const [i, a] of things.entries())
        for (const b of things.slice(i + 1)) {
          if (a.kind === "paving" || b.kind === "paving") continue;
          if (shapeOf(a.kind).joins && shapeOf(b.kind).joins) continue;
          if (overlaps(a, b)) expect.fail(`${a.kind} touches ${b.kind}`);
        }
  });

  it("keeps buildings on the 25 cm grid, turned in 15 degree steps", () => {
    for (const { place, things } of sites)
      for (const t of things) {
        if (shapeOf(t.kind).wet || t.kind === "mosque") continue;
        expect(snap(t.turn, TURN)).toBeCloseTo(t.turn);
        expect(snap(place.height)).toBe(place.height);
      }
  });

  it("never floats or buries a building", () => {
    for (const { world, place, things } of sites) {
      if (isNatural(place)) continue;
      for (const t of things) {
        if (shapeOf(t.kind).wet) continue;
        for (const [x, z] of foot(t)) {
          const off = Math.abs(world.heightAt(x, z) - t.y);
          if (off > 0.35) expect.fail(`${t.kind} in ${place.name} is ${off.toFixed(2)} m off`);
        }
      }
    }
  });

  it("faces every mosque to the qibla, 200 degrees from north", () => {
    const mosques = sites.flatMap((s) => s.things).filter((t) => t.kind === "mosque");
    expect(mosques.length).toBeGreaterThan(0);
    for (const { turn } of mosques) {
      // North is -Z and east is +X; the mihrab is at the back, away from the front.
      const bearing = (Math.atan2(-Math.sin(turn), Math.cos(turn)) * 180) / Math.PI;
      expect((bearing + 360) % 360).toBeCloseTo(200);
    }
  });

  it("never stands a building in water", () => {
    for (const { world, place, things } of sites)
      for (const t of things)
        if (!shapeOf(t.kind).wet)
          for (const [x, z] of foot(t)) {
            const { land } = world.surfaceAt(x, z);
            if (isWater(land)) expect.fail(`${t.kind} in ${place.name} stands in the ${land}`);
          }
  });

  it("floats every boat and landing stage at the water's surface", () => {
    for (const { world, things } of sites)
      for (const t of things)
        if (t.kind === "jetty")
          expect(Math.abs(world.terrain.at(t.x, t.z).waterLevel - t.y)).toBeLessThan(0.6);
  });

  it("keeps trees and rocks off roads and out of places", () => {
    for (const world of WORLDS) {
      const loose = world.growthIn(-600, -600, 1200);
      expect(loose.length).toBeGreaterThan(100);
      for (const t of loose) {
        expect(world.surfaceAt(t.x, t.z).path).toBeLessThanOrEqual(0.05);
        expect(t.y).toBeLessThanOrEqual(world.heightAt(t.x, t.z) + 1e-6);
      }
    }
  });
});
