import * as THREE from "three";
import {
  angleDelta,
  PLAYER_RADIUS,
  type PlayerState,
  type Settle,
  stepPlayer,
} from "../game/controller";
import { daylightAt, nextPrayer, PRAYERS, prayerAt, wrapHour } from "../game/daylight";
import { createDoubleTap, type Flight, stepFlight } from "../game/flight";
import { readEdits } from "../game/holding";
import { isRunning, moveIntentFromKeys, trackHeldKeys } from "../game/input";
import { createFixedStepper } from "../game/loop";
import { createMoves } from "../game/moves";
import { hasRoom, pushOut, raycastObstacles, topUnder } from "../game/obstacles";
import { EYE_HEIGHT, HEADROOM } from "../game/stance";
import { easeWeather, WEATHERS, type WeatherName, weatherAt } from "../game/weather";
import { createHud } from "../hud";
import { loadAssets } from "../render/assets";
import { air, createAtmosphere } from "../render/atmosphere";
import { createFires } from "../render/fire";
import { type Clearance, createFollowCamera } from "../render/followCamera";
import { LOOKS, lookNamed } from "../render/looks";
import { createPost } from "../render/post";
import { createQualityGovernor } from "../render/quality";
import { createSunlight } from "../render/sunlight";
import { surface } from "../render/surface";
import { createTownsperson } from "../render/townsperson";
import { createWeather } from "../render/weather";
import type { Land } from "../worldgen/land";
import { seedFromText } from "../worldgen/noise";
import { gap } from "../worldgen/places";
import { createWorld } from "../worldgen/world";
import { createGroundView, VIEW } from "./groundView";
import { createGrower } from "./grower";
import { createHands } from "./hands";
import { loadModels, windowGlow } from "./models";
import { createThingsView } from "./thingsView";

/** Walk or fly through a generated world: `?world=name&at=x,z,heading&time=night`. */
const STEP = 1 / 60;
/** Real minutes in a whole day, if you leave time to itself. */
const DAY_MINUTES = 48;
/** Seconds to bring on the next prayer time by hand. */
const SKIP_SECONDS = 7;
const SHADOW_REACH = 100;
/** Deeper than this and you'd be swimming. */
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
const things = createThingsView(
  scene,
  models,
  grower,
  onCaster,
  sun.redraw,
  readEdits(remembered(EDITS_KEY)),
);
const ground = await createGroundView(scene, renderer, grower, (mesh, isNew) => {
  onCaster(mesh, isNew);
  sun.redraw();
});
const character = createTownsperson(assets);
scene.add(character.root);
sun.addMover(character.root);

let bridges = world.bridgesNear(at[0] ?? 0, at[1] ?? 0);
let bridgesFor = "";
/** Height of whatever you would stand on here. */
function footing(x: number, z: number) {
  const cell = `${Math.floor(x / 200)},${Math.floor(z / 200)}`;
  if (cell !== bridgesFor) {
    bridgesFor = cell;
    bridges = world.bridgesNear(x, z);
  }
  const height = world.heightAt(x, z);
  const deck = world.deckAt(x, z, bridges);
  return Math.max(height, deck ?? height, things.deckAt(x, z) ?? height);
}
/** How high you can step up onto planks. */
const STEP_UP = 0.6;

const settle: Settle = (to, from) => {
  const y = footing(from.x, from.z);
  const { body } = moves;
  const feetAt = Math.max(y, body.y);
  const canStand = (p: { x: number; z: number }) => {
    const next = footing(p.x, p.z);
    const run = Math.hypot(p.x - from.x, p.z - from.z);
    const rise = next - y;
    const isPlank = rise < STEP_UP && things.deckAt(p.x, p.z) === next;
    const isCleared = body.isAloft && next < body.y;
    if (rise > run * CLIMB + 0.02 && rise > 0.03 && !isPlank && !isCleared) return false;
    const { waterLevel } = world.surfaceAt(p.x, p.z);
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

const clearance: Clearance = (from, dir, limit) => {
  let free = raycastObstacles(from, dir, limit, things.near(from.x, from.z), 0.3);
  for (let d = 0.6; d < free; d += 0.6) {
    const floor = world.heightAt(from.x + dir.x * d, from.z + dir.z * d) + 0.35;
    if (from.y + dir.y * d < floor) free = d - 0.5;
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
  Math.max(footing(x, z), topUnder({ x, z }, y, things.near(x, z)) ?? Number.NEGATIVE_INFINITY);
/** Where her feet go when she gets up from a bench: in front of it. */
const SEAT_EXIT = 0.55;
const moves = createMoves(held, (height) => {
  const out = glide?.isSeat ? SEAT_EXIT : 0;
  const { x, z } = glide?.isSeat ? glide : state;
  const at = { x: x + Math.sin(state.heading) * out, z: z + Math.cos(state.heading) * out };
  return hasRoom(at, moves.body.y, height, PLAYER_RADIUS, things.near(at.x, at.z));
});
const hands = createHands(
  scene,
  models,
  {
    around: things.around,
    take: things.take,
    put(t) {
      things.put(t);
      remember(EDITS_KEY, JSON.stringify(things.edits));
    },
  },
  (x, z, y, radius) => {
    const floor = underfoot(x, z, y);
    const isLevel = Math.abs(floor - y) < 0.7 && world.surfaceAt(x, z).waterLevel - floor < 0.3;
    if (!radius) return floor;
    return isLevel && hasRoom({ x, z }, floor - 0.35, 1, radius, things.near(x, z))
      ? floor
      : undefined;
  },
  (mesh, isNew) => (isNew ? sun.addMover(mesh) : sun.removeMover(mesh)),
);
/** Somewhere to slide to when sitting down on a bench or getting up from it. */
let glide: { x: number; z: number; heading: number; isSeat: boolean } | undefined;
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
  if (e.code === "KeyF" || (e.code === "Space" && doubleTap(e.timeStamp))) {
    if (flight) land();
    else takeOff();
  } else if (!flight && !(e.code === "KeyX" && !hands.isDragging && pressSit()))
    moves.press(e.code, hands.isDragging);
  if (e.code === "KeyG" && !flight && !moves.body.isAloft && !glide) {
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
function tell(x: number, z: number, now: number) {
  if (now - toldAt < 400) return;
  toldAt = now;
  const here = { x, z };
  const place = world.placesNear(x, z).find((p) => gap(p, here) < p.radius + 15);
  const land = LAND_NAMES[world.surfaceAt(x, z).land];
  const away = Math.round(Math.hypot(x, z) / 10) * 10;
  const spot = place ? `${place.name}, ${land.toLowerCase()}` : land;
  where.textContent = away > 60 ? `${spot} · ${away} m from camp` : spot;
  hint.textContent = flight ? "" : hands.hint(state);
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

/** Ripples where the player walks through water. */
let sinceRing = 0;
function wade(dt: number) {
  if (flight) return;
  const depth = world.surfaceAt(feet.x, feet.z).waterLevel - feet.y;
  const speed = Math.hypot(state.vx, state.vz);
  sinceRing += dt * (0.35 + speed * 0.9);
  if (depth < 0.05 || sinceRing < 1) return;
  sinceRing = 0;
  ground.stir(feet.x, feet.z, 0.25 + Math.min(1, speed * 0.2));
}

function frame(dt: number, now: number) {
  time += dt;
  const steps = stepper.advance(dt);
  for (let i = 0; i < steps && !flight; i++) {
    previous = state;
    footBefore = moves.body.y;
    const { intent, pace } = moves.step(underfoot(state.x, state.z, moves.body.y), STEP);
    if (slide(STEP)) continue;
    const heading = hands.step(state, STEP);
    const facing = hands.isDragging ? follow.yaw + Math.PI : undefined;
    const next = stepPlayer(
      { ...state, heading },
      intent,
      pace * hands.pace,
      follow.yaw,
      settle,
      STEP,
      facing,
    );
    // Something dragged stops her where it would hit a wall.
    const { x, z } = state;
    state = hands.fits(next, moves.body.y) ? next : { x, z, vx: 0, vz: 0, heading };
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
    if (body.isAloft) footY = footBefore + (body.y - footBefore) * a;
    else {
      const floor = underfoot(drawn.x, drawn.z, body.y);
      footY += (floor - footY) * (1 - Math.exp(-30 * dt));
    }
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
    });
    motion.impact = Math.max(motion.impact, hands.takeDip());
    character.root.position.y = footY;
    character.update(drawn, dt, motion);
    character.root.updateMatrixWorld(true);
    hands.update(drawn, footY, character.grip, dt);
    follow.update(drawn, dt, footY, EYE_HEIGHT[body.stance], motion.lean);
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
  precipitation.update(conditions, time, smokeLight.multiplyScalar(2.2));
  wade(dt);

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
      wear: (id: string) => wear(lookNamed(id)),
      character,
      sun,
    },
  });
