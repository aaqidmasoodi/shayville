import * as THREE from "three";
import { craftOf } from "../game/boating";
import {
  type Climb,
  climbName,
  climbPose,
  startClimb,
  stepClimb,
  treeAhead,
} from "../game/climbing";
import {
  angleDelta,
  PLAYER_RADIUS,
  type PlayerState,
  type Settle,
  stepPlayer,
} from "../game/controller";
import { daylightAt, nextPrayer, PRAYERS, prayerAt, wrapHour } from "../game/daylight";
import { createDoubleTap, type Flight, stepFlight } from "../game/flight";
import { draftOf } from "../game/floating";
import { heftOf, readEdits } from "../game/holding";
import { isRunning, moveIntentFromKeys, trackHeldKeys } from "../game/input";
import { createFixedStepper } from "../game/loop";
import { createMoves } from "../game/moves";
import { hasRoom, pushOut, raycastObstacles, topUnder } from "../game/obstacles";
import { EYE_HEIGHT, HEADROOM, turnOf } from "../game/stance";
import { FLOAT, isUnder, type Waters } from "../game/swimming";
import { outfitAfter, outfitNamed } from "../game/wardrobe";
import { easeWeather, WEATHERS, type WeatherName, weatherAt } from "../game/weather";
import { createHud } from "../hud";
import { loadAssets } from "../render/assets";
import { air, createAtmosphere } from "../render/atmosphere";
import { createBeams } from "../render/beams";
import { createFires } from "../render/fire";
import { type Clearance, createFollowCamera } from "../render/followCamera";
import { LOOKS, lookNamed } from "../render/looks";
import { createPost } from "../render/post";
import { createQualityGovernor } from "../render/quality";
import { createSplashes } from "../render/splash";
import { createSunlight } from "../render/sunlight";
import { surface } from "../render/surface";
import { createTownsperson } from "../render/townsperson";
import { createWeather } from "../render/weather";
import type { Land } from "../worldgen/land";
import { seedFromText } from "../worldgen/noise";
import { shapeOf, type Thing } from "../worldgen/pieces";
import { gap } from "../worldgen/places";
import { createWorld } from "../worldgen/world";
import { createDrifting } from "./drift";
import { createGroundView, type Hull, VIEW } from "./groundView";
import { createGrower } from "./grower";
import { createHands } from "./hands";
import { loadModels, windowGlow } from "./models";
import { createRowing } from "./rowing";
import { createThingsView } from "./thingsView";

/** Walk or fly through a generated world: `?world=name&at=x,z,heading&time=night`. */
const STEP = 1 / 60;
/** Real minutes in a whole day, if you leave time to itself. */
const DAY_MINUTES = 48;
/** Seconds to bring on the next prayer time by hand. */
const SKIP_SECONDS = 7;
const SHADOW_REACH = 100;
/** As deep as she can go with her hands full. */
const WADE = 1.05;
/** Steepest climb, as rise over run. */
const CLIMB = 1.15;

const LAND_NAMES: Record<Land, string> = {
  sea: "The sea",
  lake: "Lake",
  river: "River",
  wadi: "Dry riverbed",
  farmland: "Farmland",
  palms: "Palm groves",
  marsh: "Marsh",
  meadow: "Meadow",
  woodland: "Woodland",
  grassland: "Grassland",
  scrub: "Scrubland",
  goldenDunes: "Golden dunes",
  redDunes: "Red dunes",
  saltFlat: "Salt flat",
  stoneDesert: "Stone desert",
  lavaField: "Black lava field",
  canyon: "Canyons",
  oasis: "Oasis",
  cedar: "Cedar forest",
  mountains: "Mountains",
  peaks: "Snowy peaks",
};

const byId = (id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing`);
  return e;
};
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  depth: false,
  // Keeps a door in front of its wall at any distance; ordinary depth shimmers past 500 m.
  reversedDepthBuffer: true,
  powerPreference: "high-performance",
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
byId("app").appendChild(renderer.domElement);

const params = new URLSearchParams(location.search);
const name = params.get("world") || "Baghdad";
const start = (params.get("at") ?? "").split(",").map(Number);
const at = start.length >= 2 && start.every(Number.isFinite) ? start : [0, 5, Math.PI];
const world = createWorld(seedFromText(name));

const scene = new THREE.Scene();
air.isOpen = true;
const fill = new THREE.HemisphereLight();
scene.add(fill);
const sun = createSunlight(scene, SHADOW_REACH);
const sky = await createAtmosphere(renderer);
scene.add(sky.dome);
const fires = createFires(scene);
const precipitation = createWeather(scene);
const splashes = createSplashes(scene);
const beams = createBeams(scene);

const assets = await loadAssets(renderer);
const grower = createGrower(world.seed);
const onCaster = (mesh: THREE.Object3D, isNew: boolean) => {
  if (isNew) sun.addScenery(mesh);
  else {
    sun.removeScenery(mesh);
    mesh.castShadow = false;
  }
};
/** The browser may refuse to remember anything. */
const remembered = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
/** What has been moved in this world, kept in this browser. */
const EDITS_KEY = `shayville-edits:${name}`;
const models = await loadModels(assets, renderer);
const saved = readEdits(remembered(EDITS_KEY));
const watersAt = (x: number, z: number): Waters => {
  const { waterLevel, current } = world.surfaceAt(x, z);
  return { level: waterLevel, bed: world.heightAt(x, z), current: current ?? [0, 0] };
};
/** Saved things that were left floating go back to floating, not into the ground. */
const isLoose = (t: Thing) => {
  if (craftOf(t.kind)) return false; // Boats stay moored where they were left.
  const { level, bed } = watersAt(t.x, t.z);
  const draft = draftOf(t);
  const isAtSurface = draft !== undefined && Math.abs(t.y - level + draft) < 0.2;
  return isAtSurface && level - bed > draft + 0.05;
};
const things = createThingsView(scene, models, grower, onCaster, sun.redraw, {
  removed: saved.removed,
  added: saved.added.filter((t) => !isLoose(t)),
});
const ground = await createGroundView(scene, renderer, grower, (mesh, isNew) => {
  onCaster(mesh, isNew);
  sun.redraw();
});
const character = createTownsperson(assets);
const OUTFIT_KEY = "shayville-outfit";
let outfit = outfitNamed(remembered(OUTFIT_KEY));
character.wear(outfit);
scene.add(character.root);
sun.addMover(character.root);

let bridges = world.bridgesNear(at[0] ?? 0, at[1] ?? 0);
let bridgesFor = "";
/** A deck this far above your feet is over your head, not under them. */
const DECK_REACH = 0.75;
/** Height of whatever you would stand on here, with your feet at `y`. */
function footing(x: number, z: number, y = Number.POSITIVE_INFINITY) {
  const cell = `${Math.floor(x / 200)},${Math.floor(z / 200)}`;
  if (cell !== bridgesFor) {
    bridgesFor = cell;
    bridges = world.bridgesNear(x, z);
  }
  const height = world.heightAt(x, z);
  const deck = Math.max(world.deckAt(x, z, bridges) ?? height, things.deckAt(x, z) ?? height);
  return deck > height && deck <= y + DECK_REACH ? deck : height;
}
/** How high you can step up onto planks. */
const STEP_UP = 0.6;

const settle: Settle = (to, from) => {
  const { body } = moves;
  const y = footing(from.x, from.z, body.y);
  const isSwimming = body.stance === "swim";
  const feetAt = Math.max(y, body.y);
  const canStand = (p: { x: number; z: number }) => {
    const next = footing(p.x, p.z, body.y);
    const deck = things.deckAt(p.x, p.z);
    // Planks at head height stop you; swimming, you pass under them.
    if (deck !== undefined && deck > next && deck < body.y + HEADROOM[body.stance]) return false;
    const { waterLevel } = world.surfaceAt(p.x, p.z);
    const run = Math.hypot(p.x - from.x, p.z - from.z);
    const rise = next - y;
    const isPlank = rise < STEP_UP && things.deckAt(p.x, p.z) === next;
    const isCleared = body.isAloft && next < body.y;
    // Nobody swims up a waterfall.
    if (isSwimming && waterLevel - body.y > FLOAT + 0.25 + run && next < waterLevel && rise > 0)
      return false;
    // Water bears you up the steepest bank, as far as its edge.
    const isBuoyed = (isSwimming || waterLevel - y > 0.1) && next < waterLevel + 0.3;
    if (rise > run * CLIMB + 0.02 && rise > 0.03 && !isPlank && !isCleared && !isBuoyed)
      return false;
    if (!hands.grip) return true;
    // Always allowed to move towards the shallows, so nobody gets stuck.
    return waterLevel - next < WADE || next >= y;
  };
  const tall = HEADROOM[body.stance];
  const p = pushOut(to, feetAt, PLAYER_RADIUS, things.near(to.x, to.z), tall);
  if (canStand(p)) return p;
  const alongX = { x: p.x, z: from.z };
  const alongZ = { x: from.x, z: p.z };
  return canStand(alongX) ? alongX : canStand(alongZ) ? alongZ : { x: from.x, z: from.z };
};

/** Deep enough that the view goes under with her. */
let isDiving = false;
const clearance: Clearance = (from, dir, limit) => {
  let free = raycastObstacles(from, dir, limit, things.near(from.x, from.z), 0.3);
  for (let d = 0.6; d < free; d += 0.6) {
    const x = from.x + dir.x * d;
    const z = from.z + dir.z * d;
    const y = from.y + dir.y * d;
    const { waterLevel } = world.surfaceAt(x, z);
    const bed = world.heightAt(x, z);
    // The view stays on her side of the surface: above it, or under it when she dives.
    const isWet = waterLevel > bed;
    const isAbove = from.y > waterLevel + 0.2;
    const isBelow = from.y < waterLevel - 0.2;
    const floor = Math.max(bed + 0.35, isWet && isAbove && !isDiving ? waterLevel + 0.25 : bed);
    const roof = isWet && isBelow && isDiving ? waterLevel - 0.12 : Number.POSITIVE_INFINITY;
    if (y < floor || y > roof) free = d - 0.5;
  }
  return Math.max(0.4, free);
};

let state: PlayerState = { x: at[0] ?? 0, z: at[1] ?? 0, vx: 0, vz: 0, heading: at[2] ?? 0 };
{
  // Links from the map can point anywhere, rivers included.
  const spot = dryNear(state.x, state.z);
  if (spot) state = { ...state, ...spot };
}
let previous = state;
const follow = createFollowCamera(renderer.domElement, clearance, state.heading + Math.PI, [
  0.25,
  VIEW * 1.5,
]);
const post = createPost(renderer);
const LOOK_KEY = "shayville-theme";
let look = lookNamed(params.get("look") ?? remembered(LOOK_KEY));
post.setLook(look);
function wear(next: typeof look) {
  look = next;
  post.setLook(next);
}
const quality = createQualityGovernor();
const held = trackHeldKeys(window);
/** What's under her feet: the ground, planks, or the top of something low enough to step on. */
const underfoot = (x: number, z: number, y: number) =>
  Math.max(footing(x, z, y), topUnder({ x, z }, y, things.near(x, z)) ?? Number.NEGATIVE_INFINITY);
/** Where her feet go when she gets up from a bench: in front of it. */
const SEAT_EXIT = 0.55;
const moves = createMoves(held, (height) => {
  const out = glide?.isSeat ? SEAT_EXIT : 0;
  const { x, z } = glide?.isSeat ? glide : state;
  const at = { x: x + Math.sin(state.heading) * out, z: z + Math.cos(state.heading) * out };
  return hasRoom(at, moves.body.y, height, PLAYER_RADIUS, things.near(at.x, at.z));
});
const save = () => {
  const { removed, added } = things.edits;
  const boat = rowing.thing;
  const loose = boat ? [...drifting.things, boat] : drifting.things;
  remember(EDITS_KEY, JSON.stringify({ removed, added: [...added, ...loose] }));
};
const drifting = createDrifting(
  scene,
  models,
  watersAt,
  things.near,
  (t) => {
    things.put(t);
    save();
  },
  (t, level) => {
    splashes.burst(t.x, level, t.z, 0.3);
    ground.stir(t.x, t.z, 0.9);
  },
);
for (const t of saved.added) if (isLoose(t)) drifting.add(t);
// Wherever things have floated to by the time you leave is where you'll find them.
window.addEventListener("pagehide", () => {
  if (drifting.things.length || rowing.thing) save();
});
const hands = createHands(
  scene,
  models,
  {
    *around(x, z, reach) {
      yield* drifting.around(x, z, reach);
      yield* things.around(x, z, reach);
    },
    take(t) {
      if (!drifting.take(t)) things.take(t);
    },
    put(t) {
      const { level, bed } = watersAt(t.x, t.z);
      const deck = things.deckAt(t.x, t.z);
      const isOnDeck = deck !== undefined && Math.abs(deck - t.y) < 0.1;
      if (level - bed > 0.3 && !isOnDeck) drifting.add(t);
      else things.put(t);
      save();
    },
  },
  (x, z, y, radius, thing) => {
    const { level, bed } = watersAt(x, z);
    const solid = underfoot(x, z, y);
    const isOverWater = solid < level - 0.3;
    const draft = draftOf(thing);
    // In water it goes in at the surface and finds its own depth from there.
    const floor = isOverWater ? Math.max(bed, level - (draft ?? 0.3)) : solid;
    const isCarried = heftOf(thing.kind)?.how === "carry";
    const isLevel = Math.abs(floor - y) < (isOverWater ? 1.5 : 0.7);
    if (isOverWater && !isCarried && draft === undefined && radius) return undefined;
    if (!radius) return floor;
    return isLevel && hasRoom({ x, z }, floor - 0.35, 1, radius, things.near(x, z))
      ? floor
      : undefined;
  },
  (x, z) => {
    const { level, bed } = watersAt(x, z);
    if (level - bed > 0.12 && moves.body.y < level) return true;
    for (const t of things.around(x, z, 2.6))
      if (t.kind === "well" || t.kind === "fountain") return true;
    return false;
  },
  (mesh, isNew) => (isNew ? sun.addMover(mesh) : sun.removeMover(mesh)),
);
const rowing = createRowing(
  scene,
  models,
  watersAt,
  (x, z, level) => {
    const bed = world.heightAt(x, z);
    // Planks bar the way, and so does anything that stands out of the water.
    if (footing(x, z) > bed + 0.01) return true;
    const p = pushOut({ x, z }, level - 0.35, 0.15, things.near(x, z), 1.2);
    return p.x !== x || p.z !== z;
  },
  {
    splash: (x, y, z, force) => splashes.burst(x, y, z, force),
    stir: (x, z, strength) => ground.stir(x, z, strength),
    shadow: (mesh, isNew) => (isNew ? sun.addMover(mesh) : sun.removeMover(mesh)),
  },
);
let climbing: Climb | undefined;
/** Metres a second up the trunk, for the animation. */
let climbRate = 0;
/** Between springing off a tree and landing. */
let isLeaping = false;
const canReach = () => {
  const { stance, isAloft } = moves.body;
  return !flight && !glide && !climbing && !rowing.thing && !hands.grip && !isAloft && stance;
};
const treeNear = () =>
  canReach() === "stand" ? treeAhead(state, things.around(state.x, state.z, 4)) : undefined;
const boatNear = () => {
  const stance = canReach();
  if (stance !== "stand" && stance !== "swim") return undefined;
  return rowing.near(state, boatsAround());
};
function* boatsAround() {
  yield* drifting.around(state.x, state.z, 6);
  yield* things.around(state.x, state.z, 6);
}
function grabTree(tree: Thing) {
  climbing = startClimb(tree, { ...state, y: moves.body.y });
  moves.hold("climb", moves.body.y);
}
/** Off the tree: dropped to her feet at the bottom, or springing away from it. */
function letGo(isLeap: boolean) {
  if (!climbing) return;
  const { side } = climbing;
  climbing = undefined;
  climbRate = 0;
  if (!isLeap) return moves.place(moves.body.y);
  moves.leap();
  isLeaping = true;
  // Where she's looking, unless that's into the trunk.
  const look = follow.yaw + Math.PI;
  const way = Math.cos(look - side) > 0.1 ? look : side;
  state = { ...state, vx: Math.sin(way) * 3.4, vz: Math.cos(way) * 3.4, heading: way };
}
function climbStep(dt: number) {
  if (!climbing) return false;
  const { x: around, z: up } = moveIntentFromKeys(held);
  const before = climbing.height;
  climbing = stepClimb(climbing, up, around, dt);
  climbRate = (climbing.height - before) / dt;
  const pose = climbPose(climbing);
  const floor = footing(pose.x, pose.z);
  if (climbRate < 0 && pose.y <= floor) {
    letGo(false);
    return false;
  }
  const k = 1 - Math.exp(-12 * dt);
  const turn = angleDelta(state.heading, pose.heading);
  state = {
    x: state.x + (pose.x - state.x) * k,
    z: state.z + (pose.z - state.z) * k,
    vx: 0,
    vz: 0,
    heading: state.heading + turn * k,
  };
  moves.hold("climb", moves.body.y + (Math.max(pose.y, floor) - moves.body.y) * k);
  return true;
}
function board(t: Thing) {
  if (!drifting.take(t)) things.take(t);
  rowing.board(t, state.heading);
  moves.hold("row", moves.body.y);
  save();
}
/** Out of the boat: on to planks or the bank if there's one beside her, or into the water. */
function disembark() {
  const boat = rowing.thing;
  if (!boat) return;
  const { level } = watersAt(state.x, state.z);
  let best: { x: number; z: number; y: number; isWater: boolean } | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (let r = 1.1; r <= 4.4; r += 0.3)
    for (let k = 0; k < 16; k++) {
      const a = state.heading + (k * Math.PI) / 8;
      const x = state.x + Math.sin(a) * r;
      const z = state.z + Math.cos(a) * r;
      const y = footing(x, z, level + 0.6);
      const depth = watersAt(x, z).level - y;
      if (y > level + 1 || !hasRoom({ x, z }, y, 1.5, PLAYER_RADIUS, things.near(x, z))) continue;
      // Dry feet if possible, then wading, then a swim; and the nearer the better.
      const cost = r + (depth > 1 ? 9 : depth > 0.1 ? 3 : 0);
      if (cost >= least || (depth > 1 && r < 1.5)) continue;
      least = cost;
      best = { x, z, y, isWater: depth > 1 };
    }
  const left = rowing.leave();
  if (left) things.put(left);
  save();
  if (!best) return moves.lower(moves.body.y);
  glide = { x: best.x, z: best.z, heading: state.heading, isSeat: false };
  if (best.isWater) moves.lower(moves.body.y);
  else {
    glide.over = best.y;
    moves.place(Math.max(best.y, moves.body.y));
  }
  sinceWater = 0;
}
function rowStep(dt: number) {
  const { x, z } = moveIntentFromKeys(held);
  const strokes = { ahead: Math.sign(z), turn: -Math.sign(x), isHurrying: isRunning(held) };
  const seat = rowing.step(strokes, dt);
  if (!seat) return false;
  if (seat.isThrown) {
    // Over the falls: she and the boat come down separately.
    const left = rowing.leave();
    if (left) things.put(left);
    save();
    state = { ...state, vx: Math.sin(state.heading) * 2, vz: Math.cos(state.heading) * 2 };
    moves.place(moves.body.y);
    return false;
  }
  const k = 1 - Math.exp(-14 * dt);
  const turn = angleDelta(state.heading, seat.heading);
  state = {
    x: state.x + (seat.x - state.x) * k,
    z: state.z + (seat.z - state.z) * k,
    vx: 0,
    vz: 0,
    heading: state.heading + turn * k,
  };
  moves.hold("row", moves.body.y + (seat.y - moves.body.y) * k);
  return true;
}
/** G for trees and B for boats. Returns true if the key did something. */
function pressReach(code: string): boolean {
  if (flight) return false;
  if (climbing) {
    if (code === "Space") letGo(true);
    else if (code === "KeyG") letGo(false);
    return code === "Space" || code === "KeyG";
  }
  if (rowing.thing) {
    if (code === "Space" || code === "KeyB") disembark();
    return true;
  }
  const boat = code === "KeyB" ? boatNear() : undefined;
  if (boat) board(boat);
  const tree = code === "KeyG" && !boat && !hands.hint(state) ? treeNear() : undefined;
  if (tree) grabTree(tree);
  return Boolean(boat || tree);
}
/**
 * Somewhere to slide to: on to a bench or off it, or out of the water or a boat. On the way to
 * planks or a bank, `over` is the height she's held up at, so she can't drop into the gap.
 */
interface Glide {
  x: number;
  z: number;
  heading: number;
  isSeat: boolean;
  over?: number;
}
let glide: Glide | undefined;
function pressSit() {
  const bench = moves.body.stance === "sit" ? undefined : hands.seat(state);
  if (!bench) return false;
  const forward = { x: Math.sin(bench.turn), z: Math.cos(bench.turn) };
  glide = {
    x: bench.x + forward.x * 0.12,
    z: bench.z + forward.z * 0.12,
    heading: bench.turn,
    isSeat: true,
  };
  moves.sit();
  return true;
}
/** Moves her along without walking. Returns false once she's free to walk. */
function slide(dt: number) {
  if (!glide) return false;
  if (glide.isSeat && moves.body.stance !== "sit") {
    const { x, z, heading } = glide;
    glide = {
      x: x + Math.sin(heading) * SEAT_EXIT,
      z: z + Math.cos(heading) * SEAT_EXIT,
      heading,
      isSeat: false,
    };
  }
  const k = 1 - Math.exp(-9 * dt);
  const turn = angleDelta(state.heading, glide.heading);
  state = {
    x: state.x + (glide.x - state.x) * k,
    z: state.z + (glide.z - state.z) * k,
    vx: 0,
    vz: 0,
    heading: state.heading + turn * k,
  };
  if (!glide.isSeat && Math.hypot(glide.x - state.x, glide.z - state.z) < 0.04) glide = undefined;
  return true;
}
/** From the water, planks just ahead to haul out on to. */
function ledgeAhead() {
  const { body } = moves;
  if (body.stance !== "swim") return undefined;
  const { level } = watersAt(state.x, state.z);
  if (isUnder(body, level)) return undefined;
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  for (const d of [0.5, 0.8, 1.1]) {
    const deck = things.deckAt(state.x + sin * d, state.z + cos * d);
    if (deck === undefined || deck < level || deck > level + 1) continue;
    const inward = d + 0.45;
    return { x: state.x + sin * inward, z: state.z + cos * inward, y: deck };
  }
  return undefined;
}
function haulOut() {
  const ledge = ledgeAhead();
  if (!ledge) return false;
  const { level } = watersAt(state.x, state.z);
  splashes.burst(state.x, level, state.z, 0.35);
  glide = { x: ledge.x, z: ledge.z, heading: state.heading, isSeat: false, over: ledge.y };
  moves.place(ledge.y);
  sinceWater = 0;
  return true;
}
const stepper = createFixedStepper(STEP);
/** `time` is a prayer's name or an hour; without it you arrive in the afternoon. */
function startHour() {
  const asked = (params.get("time") ?? "asr").toLowerCase();
  const prayer = PRAYERS.find((p) => p.name.toLowerCase() === asked);
  if (prayer) return prayer.hour;
  const hour = Number(asked);
  return asked === "night" ? 22 : Number.isFinite(hour) ? hour : PRAYERS[2].hour;
}
let hour = startHour();
let daysPassed = 0;
let choice: WeatherName =
  WEATHERS.find((w) => w === params.get("weather")?.toLowerCase()) ?? "natural";
const weatherNow = () =>
  weatherAt(world.seed, daysPassed * 24 + hour, world.surfaceAt(feet.x, feet.z).land, choice);
/** Hours still to run through quickly. */
let skipping = 0;
let skipRate = 0;
const hud = createHud(() => {
  const now = hour + skipping;
  skipping += wrapHour(nextPrayer(now).hour - now);
  skipRate = skipping / SKIP_SECONDS;
});

/** Nearest spot to stand that isn't deep water, or undefined out at sea. */
function dryNear(x: number, z: number) {
  const isDry = (px: number, pz: number) =>
    world.surfaceAt(px, pz).waterLevel - footing(px, pz) < WADE * 0.6;
  if (isDry(x, z)) return { x, z };
  for (let r = 4; r < 400; r += 4)
    for (let k = 0; k < 16; k++) {
      const px = x + Math.sin((k * Math.PI) / 8) * r;
      const pz = z + Math.cos((k * Math.PI) / 8) * r;
      if (isDry(px, pz)) return { x: px, z: pz };
    }
  return undefined;
}

/** Flying, for looking a world over quickly. Undefined while walking. */
let flight: Flight | undefined;
let footY = footing(state.x, state.z);
moves.place(footY);
let footBefore = footY;
const floorAt = (x: number, z: number) => Math.max(footing(x, z), world.surfaceAt(x, z).waterLevel);
const doubleTap = createDoubleTap();

function takeOff() {
  climbing = undefined;
  if (rowing.thing) {
    const left = rowing.leave();
    if (left) things.put(left);
    save();
  }
  hands.release(state, moves.body.y);
  glide = undefined;
  const { x, y, z } = follow.camera.position;
  // Start from where you are already looking from, with a hop so it's clear you've left.
  flight = { at: { x, y, z }, velocity: { x: 0, y: 14, z: 0 } };
  follow.setFree(true);
  character.root.visible = false;
  document.documentElement.dataset.flying = "true";
}
function land() {
  if (!flight) return;
  const { x, y, z } = flight.at;
  const spot = dryNear(x - Math.sin(follow.yaw) * 4, z - Math.cos(follow.yaw) * 4);
  if (!spot) return; // Nothing but sea below: stay up.
  state = { ...spot, vx: 0, vz: 0, heading: follow.yaw + Math.PI };
  previous = state;
  const ground = footing(spot.x, spot.z);
  footY = Math.max(ground, Math.min(y - 1.5, ground + 60));
  footBefore = footY;
  moves.place(footY);
  flight = undefined;
  document.documentElement.dataset.flying = "false";
  follow.setFree(false);
}
function fly(dt: number, now: Flight) {
  const { camera, yaw, pitch } = follow;
  const up = Number(held.has("Space") || held.has("KeyE"));
  const down = Number(held.has("KeyQ") || held.has("KeyC"));
  const move = moveIntentFromKeys(held);
  const isFast = isRunning(held);
  const next = stepFlight(now, { move, climb: up - down, isFast, yaw, pitch }, floorAt, dt);
  camera.position.copy(next.at);
  camera.rotation.set(-pitch, yaw, 0, "YXZ");
  return next;
}
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    // Otherwise it would scroll, or press whichever button was clicked last.
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  if (e.repeat) return;
  // Leaping from a tree or out of a boat isn't the first half of taking off.
  const isHeldFast = Boolean(climbing || rowing.thing);
  if (e.code === "KeyF" || (e.code === "Space" && !isHeldFast && doubleTap(e.timeStamp))) {
    if (flight) land();
    else takeOff();
  } else if (pressReach(e.code)) {
    return;
  } else if (e.code === "Space" && !flight && haulOut()) {
    // Out of the water and on to the planks.
  } else if (!flight && !(e.code === "KeyX" && !hands.isDragging && pressSit()))
    moves.press(e.code, hands.isDragging);
  const isFree = !moves.body.isAloft && moves.body.stance !== "swim" && !glide;
  if (e.code === "KeyG" && !flight && isFree) {
    if (moves.body.stance !== "stand") moves.press("Space");
    const trouble = hands.toggle(state, moves.body.y);
    if (trouble) announce(trouble);
  }
  if (e.code === "KeyR") {
    choice = WEATHERS[(WEATHERS.indexOf(choice) + 1) % WEATHERS.length] ?? "natural";
    announce(`Weather: ${choice}`);
  }
  if (e.code === "KeyL") {
    wear(LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length] ?? LOOKS[0]);
    announce(`Look: ${look.name}`);
    remember(LOOK_KEY, look.id);
  }
  if (e.code === "KeyK" && !flight) {
    outfit = outfitAfter(outfit);
    character.wear(outfit);
    remember(OUTFIT_KEY, outfit.id);
    announce(outfit.name);
  }
  if (e.code === "KeyM")
    window.open(`/map.html?world=${encodeURIComponent(name)}`, "shayville-map");
});

const bufferSize = new THREE.Vector2();
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * quality.scale);
  renderer.setSize(w, h);
  renderer.getDrawingBufferSize(bufferSize);
  post.resize(bufferSize.x, bufferSize.y);
  // The first thing to go on a machine that can't keep up.
  post.setShading(quality.scale > 0.9);
  follow.camera.aspect = w / Math.max(1, h);
  follow.camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const where = byId("where");
const hint = byId("hint");
let toldAt = 0;
function announce(text: string) {
  where.textContent = text;
  toldAt = performance.now() + 1200;
}
let hasDived = false;
function hintNow() {
  if (climbing) return "W S  up and down · A D  around · Space  leap off";
  if (rowing.thing) return "W S  paddle · A D  steer · Shift  harder · B  get out";
  const boat = boatNear();
  const boatName = boat && `B  get into the ${craftOf(boat.kind)?.name}`;
  if (moves.body.stance !== "swim") {
    const thing = hands.hint(state);
    if (boatName) return thing ? `${boatName} · ${thing}` : boatName;
    const tree = thing ? undefined : treeNear();
    return tree ? `G  climb the ${climbName(tree.kind)}` : thing;
  }
  if (boatName) return boatName;
  if (ledgeAhead()) return "Space  climb out";
  return hasDived ? "" : "Hold C to dive, Space to come up";
}
function tell(x: number, z: number, now: number) {
  if (now - toldAt < 400) return;
  toldAt = now;
  const here = { x, z };
  const place = world.placesNear(x, z).find((p) => gap(p, here) < p.radius + 15);
  const land = LAND_NAMES[world.surfaceAt(x, z).land];
  const away = Math.round(Math.hypot(x, z) / 10) * 10;
  const spot = place ? `${place.name}, ${land.toLowerCase()}` : land;
  where.textContent = away > 60 ? `${spot} · ${away} m from camp` : spot;
  hint.textContent = flight ? "" : hintNow();
  history.replaceState(
    null,
    "",
    `?world=${encodeURIComponent(name)}&at=${x.toFixed(0)},${z.toFixed(0)},${state.heading.toFixed(2)}`,
  );
}

const eye = new THREE.Vector3();
const feet = new THREE.Vector3();
const tint = new THREE.Color();
let time = 0;
feet.set(state.x, 0, state.z);
let conditions = weatherNow();

/** Seconds since she was last in the water. */
let sinceWater = 999;
let sinceRing = 0;
let sinceBubble = 0;
let sinceDrip = 0;
let swimLift = 0;
const DRY_SECONDS = 80;
const hulls: Hull[] = [];
const breathBar = byId("breath");
const mouth = new THREE.Vector3();

/** Everything water does around her: ripples, spray, bubbles, wet clothes, lapping at boats. */
function wet(dt: number) {
  const { level, bed } = watersAt(feet.x, feet.z);
  const { uDeep, uDeepTint } = air.uniforms;
  const isNear = level - bed > 0.02 || world.surfaceAt(feet.x, feet.z).toWater < 45;
  const isEyeUnder = !flight && isDiving && follow.camera.position.y < level;
  const { uSun, uSunDir, uFill } = ground.water;
  const sunshine = isNear ? Math.min(1, uSun.value.g * 0.3) : 0;
  uDeep.value.set(isNear ? level : -1e4, Number(isEyeUnder), time, sunshine);
  uDeepTint.value
    .copy(uSun.value)
    .multiplyScalar(Math.max(0.15, uSunDir.value.y) * 0.32)
    .add(uFill.value);
  const { r, g, b } = uDeepTint.value;
  uDeepTint.value.setRGB(r * 0.08, g * 0.27, b * 0.27);
  beams.update(isEyeUnder, sunshine, uSun.value, uSunDir.value, time);

  hulls.length = 0;
  if (flight) {
    ground.float(hulls);
    breathBar.style.opacity = "0";
    return;
  }
  const { body } = moves;
  const isSwimming = body.stance === "swim";
  const depth = level - feet.y;
  const speed = Math.hypot(state.vx, state.vz);
  const under = isUnder(body, level);
  if (under) hasDived = true;
  const along = [state.vx, state.vz] as const;

  const impact = moves.takeSplash();
  if (impact > 0.5) {
    const force = Math.min(1.5, impact / 6);
    splashes.burst(feet.x, level, feet.z, force, along);
    for (let i = 0; i < 2; i++) ground.stir(feet.x, feet.z, 0.8 + force);
    if (isSwimming) splashes.bubbles(feet.x, level - 1, feet.z, 1, 30);
  }
  sinceRing += dt * (0.35 + speed * (isSwimming ? 1.3 : 0.9));
  if (depth > 0.05 && !under && sinceRing >= 1) {
    sinceRing = 0;
    ground.stir(feet.x, feet.z, 0.25 + Math.min(1, speed * 0.25));
    const ahead = isSwimming ? 0.45 : 0.1;
    if (speed > 0.8)
      splashes.burst(
        feet.x + Math.sin(state.heading) * ahead,
        level,
        feet.z + Math.cos(state.heading) * ahead,
        Math.min(0.3, speed * 0.06),
        along,
      );
  }
  sinceBubble += dt * (0.5 + speed);
  if (under && sinceBubble > 1.1) {
    sinceBubble = 0;
    character.mouth(mouth);
    const count = 3 + Math.round(Math.random() * 5);
    splashes.bubbles(mouth.x, mouth.y, mouth.z, level - mouth.y, count);
  }

  // Clothes soak to the waterline at once and dry slowly, dripping to begin with.
  const { soak } = character;
  if (depth > 0.05) {
    const line = isSwimming ? (under ? 2 : 1.5) : depth;
    soak.set(Math.max(soak.y > 0.05 ? soak.x : 0, line), 1);
    sinceWater = 0;
  } else {
    sinceWater += dt;
    soak.y = Math.max(0, soak.y - dt / DRY_SECONDS);
    sinceDrip += dt * Math.max(0, 14 - sinceWater);
    if (soak.y > 0.1 && sinceDrip > 1) {
      sinceDrip = 0;
      const a = Math.random() * Math.PI * 2;
      const tall = Math.min(soak.x, 0.2 + Math.random() * 0.7);
      splashes.drip(feet.x + Math.cos(a) * 0.2, feet.y + tall, feet.z + Math.sin(a) * 0.2);
    }
  }
  breathBar.style.opacity = under || body.breath < 0.98 ? "1" : "0";
  breathBar.style.setProperty("--left", String(body.breath));
  breathBar.dataset.low = String(body.breath < 0.25);

  if (depth > 0.03 && !under) {
    const reach = isSwimming ? Math.min(0.75, speed * 0.6) : 0;
    const sin = Math.sin(state.heading) * reach;
    const cos = Math.cos(state.heading) * reach;
    hulls.push({
      ax: feet.x + sin * 0.6,
      az: feet.z + cos * 0.6,
      bx: feet.x - sin,
      bz: feet.z - cos,
      radius: isSwimming || depth > 0.5 ? 0.2 : 0.11,
      stir: Math.min(1, speed * 0.45),
      isHollow: false,
    });
  }
  const mine = rowing.thing;
  if (mine) hulls.push({ ...hullOf(mine), stir: Math.min(1, 0.12 + rowing.speed * 0.4) });
  if (isNear) for (const t of boatsNear()) hulls.push(hullOf(t));
  ground.float(hulls);
}
/** Moored boats are looked up now and then, since they stay put. */
let boats: Thing[] = [];
let boatsAt = -9;
function* boatsNear() {
  yield* drifting.around(feet.x, feet.z, 40);
  if (time - boatsAt > 0.8) {
    boatsAt = time;
    const away = (t: Thing) => Math.hypot(t.x - feet.x, t.z - feet.z);
    boats = [...things.around(feet.x, feet.z, 55)]
      .filter((t) => t.kind === "quffa" || t.kind === "skiff")
      .filter((t) => Math.abs(t.y - watersAt(t.x, t.z).level) < 0.1)
      .sort((a, b) => away(a) - away(b));
  }
  yield* boats;
}
function hullOf({ kind, x, z, turn, scale }: Thing): Hull {
  const half = kind === "skiff" ? 1.8 : 0;
  const { hx, hz } = shapeOf(kind);
  const sin = Math.sin(turn) * half;
  const cos = Math.cos(turn) * half;
  return {
    ax: x - sin,
    az: z - cos,
    bx: x + sin,
    bz: z + cos,
    radius: kind === "quffa" ? 1.2 : kind === "skiff" ? 0.5 : Math.min(hx, hz) * scale * 0.75,
    stir: 0.12,
    isHollow: kind === "quffa" || kind === "skiff",
  };
}

function frame(dt: number, now: number) {
  time += dt;
  const steps = stepper.advance(dt);
  for (let i = 0; i < steps && !flight; i++) {
    previous = state;
    footBefore = moves.body.y;
    const waters = watersAt(state.x, state.z);
    const under = underfoot(state.x, state.z, moves.body.y);
    const floor = Math.max(under, glide?.over ?? under);
    const { intent, pace } = moves.step(floor, STEP, waters);
    drifting.step({ ...state, y: moves.body.y }, STEP);
    if (slide(STEP) || climbStep(STEP) || rowStep(STEP)) continue;
    if (isLeaping && !moves.body.isAloft) isLeaping = false;
    const heading = hands.step(state, STEP);

    const next = stepPlayer(
      { ...state, heading },
      intent,
      pace * hands.pace,
      follow.yaw,
      settle,
      STEP,
      {
        turn: hands.isDragging ? 1.6 : turnOf(moves.body.stance, isRunning(held)),
        backsUp: moves.body.stance === "lie",
        facing: hands.isDragging ? follow.yaw + Math.PI : undefined,
        grip: isLeaping ? 0.12 : 1,
      },
    );
    // Something dragged stops her where it would hit a wall.
    const { x, z } = state;
    state = hands.fits(next, moves.body.y) ? next : { x, z, vx: 0, vz: 0, heading };
    if (moves.body.stance === "swim") {
      // The current takes her along; her own speed stays hers.
      const [cx, cz] = waters.current;
      const carry = 0.35 * STEP;
      state = { ...state, ...settle({ x: state.x + cx * carry, z: state.z + cz * carry }, state) };
    }
  }
  const a = stepper.alpha;
  const drawn: PlayerState = {
    x: previous.x + (state.x - previous.x) * a,
    z: previous.z + (state.z - previous.z) * a,
    vx: state.vx,
    vz: state.vz,
    heading: previous.heading + (state.heading - previous.heading) * a,
  };
  if (flight) {
    flight = fly(dt, flight);
    const { x, y, z } = flight.at;
    feet.set(x, world.heightAt(x, z), z);
    eye.set(x, y - feet.y, z);
  } else {
    // Feet meet the ground exactly; only sharp edges like a bridge's end are eased.
    const { body } = moves;
    const isSwimming = body.stance === "swim";
    const isCarried = climbing !== undefined || rowing.thing !== undefined;
    if (body.isAloft || isSwimming || isCarried) {
      const y = footBefore + (body.y - footBefore) * a;
      footY = isSwimming ? footY + (y - footY) * (1 - Math.exp(-22 * dt)) : y;
    } else {
      const floor = underfoot(drawn.x, drawn.z, body.y);
      // Climbing out of water takes a moment.
      const rate = sinceWater < 0.7 && floor > footY + 0.05 ? 7 : 30;
      footY += (floor - footY) * (1 - Math.exp(-rate * dt));
    }
    const { level } = watersAt(drawn.x, drawn.z);
    const speed = Math.hypot(state.vx, state.vz);
    const isDeepDown = isSwimming && isUnder(body, level);
    isDiving = isSwimming && level - body.y > FLOAT + 0.55;
    // Swimming along the top she lies flat, so she rides higher to keep her face out.
    const lifted = isSwimming && !isDeepDown ? 0.3 * Math.min(1, speed / 0.4) : 0;
    swimLift += (lifted - swimLift) * (1 - Math.exp(-5 * dt));
    const pitch = Math.max(-0.9, Math.min(1, -Math.atan2(body.rise, speed + 0.5)));
    const ahead = { x: Math.sin(drawn.heading) * 0.6, z: Math.cos(drawn.heading) * 0.6 };
    const isLying = body.stance === "lie";
    const motion = moves.motion(state, {
      grip: hands.grip,
      isSeated: glide?.isSeat ?? false,
      slope: isLying
        ? Math.atan2(
            footing(drawn.x + ahead.x, drawn.z + ahead.z) -
              footing(drawn.x - ahead.x, drawn.z - ahead.z),
            1.2,
          )
        : 0,
      pitch: isDeepDown ? pitch : 0,
      climbing: climbRate,
      stroke: rowing.stroke,
    });
    motion.impact = Math.max(motion.impact, hands.takeDip());
    const bob = isSwimming && !isDeepDown ? 0.025 * Math.sin(time * 1.7) : 0;
    character.root.position.y = footY + swimLift + bob;
    character.update(drawn, dt, motion);
    character.root.updateMatrixWorld(true);
    hands.update(drawn, footY, character.grip, dt);
    drifting.update(drawn, a, time);
    rowing.update(character.palms, a, time, dt);
    // Until she dives the view rides above the waves, whatever she does in them.
    const seenAt = isSwimming && !isDiving ? Math.max(footY, level - 0.95) : footY;
    follow.update(drawn, dt, seenAt, EYE_HEIGHT[body.stance], motion.lean);
    // Pressed against a wall, the camera sits inside your head: see through your eyes.
    character.root.visible = follow.distance > 1.3;
    feet.set(drawn.x, footY, drawn.z);
    eye.set(drawn.x, 0, drawn.z);
  }
  follow.camera.updateMatrixWorld();
  surface.uTime.value = time;
  surface.uEye.value.copy(eye);

  const isSkipping = skipping > 0;
  const passed = isSkipping ? Math.min(skipping, skipRate * dt) : (dt * 24) / (DAY_MINUTES * 60);
  if (isSkipping) skipping -= passed;
  if (hour + passed >= 24) daysPassed++;
  hour = wrapHour(hour + passed);
  conditions = easeWeather(conditions, weatherNow(), dt);
  const day = daylightAt(hour);
  hud.setTime(prayerAt(hour)?.name ?? "Morning", hour);
  const { storm, rain, heat } = conditions;
  sky.apply(day, conditions, time, hour, feet.y);
  const shine = day.lightIntensity * (1 - 0.88 * storm) * look.sun;
  // A bare sun makes shape; too much light from the sky flattens it. Dusk and night need all of it.
  const skyLight =
    day.fillIntensity *
    (1 - (1 - look.fill) * Math.min(1, day.lightIntensity / 3.5) * (1 - day.night));
  sun.light.color.setRGB(...day.light);
  sun.light.intensity = shine;
  fill.color.setRGB(...day.skyFill);
  fill.groundColor.setRGB(...day.groundFill);
  fill.intensity = skyLight;
  const { uSun, uSunDir, uFill } = ground.water;
  uSun.value.setRGB(...day.light).multiplyScalar(shine);
  uSunDir.value.set(...day.lightDir);
  uFill.value.copy(tint.setRGB(...day.skyFill)).multiplyScalar(skyLight * 0.5);

  windowGlow.value = 2.2 * Math.max(0, (day.lamps - 0.4) / 0.6);
  const smokeLight = tint
    .setRGB(...day.skyFill)
    .multiplyScalar(0.16 * day.fillIntensity + 0.05 * shine);
  fires.update(things.fires(), feet, time, Math.max(day.lamps, storm * 0.75), smokeLight, rain);
  splashes.update(time, smokeLight.multiplyScalar(2.2));
  precipitation.update(conditions, time, smokeLight);
  wet(dt);

  grower.deliver(3);
  ground.update(eye);
  things.update(eye, follow.camera);
  sun.update(day.lightDir, feet, !isSkipping);
  renderer.info.reset();
  post.render(scene, follow.camera, day, day.night, heat, time);
  hud.frame(renderer.info, quality.scale);
  tell(feet.x, feet.z, now);
}

// Grow everything around you before opening your eyes.
while (true) {
  eye.set(state.x, 0, state.z);
  follow.update(state, 1, footing(state.x, state.z), EYE_HEIGHT.stand);
  follow.camera.updateMatrixWorld();
  surface.uEye.value.copy(eye);
  grower.deliver(200);
  ground.update(eye);
  things.update(eye, follow.camera);
  if (!grower.isBusy && !ground.waiting) break;
  await new Promise((r) => setTimeout(r, 30));
}
await sky.preload(daylightAt(hour), conditions);
things.setWarming(true);
things.update(eye, follow.camera);
await post.prepare(scene, follow.camera);
// Two frames, because scenery and people take turns at drawing their shadows.
for (let i = 0; i < 2; i++) {
  sun.redraw();
  frame(0, 0);
}
things.setWarming(false);
byId("loading").remove();
document.documentElement.dataset.ready = "true";

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const elapsed = Math.max(0, now - last);
  last = now;
  frame(Math.min(elapsed / 1000, 0.1), now);
  // Racing over the land is a burst of loading, not a sign that the picture is too costly.
  if (!flight && quality.sample(elapsed)) resize();
});

if (import.meta.env.DEV)
  Object.assign(window, {
    explore: {
      renderer,
      follow,
      scene,
      frame,
      post,
      moves,
      hands,
      things,
      drifting,
      rowing,
      world,
      air,
      wear: (id: string) => wear(lookNamed(id)),
      /** Put her somewhere, for tests. */
      stand(x: number, z: number, heading: number, y = footing(x, z)) {
        state = { x, z, vx: 0, vz: 0, heading };
        previous = state;
        moves.place(y);
        footY = footBefore = y;
      },
      character,
      sun,
    },
  });
