import * as THREE from "three";
import { type PlayerState, stepPlayer } from "./game/controller";
import { isRunning, trackHeldKeys } from "./game/input";
import { createFixedStepper } from "./game/loop";
import { moodAt } from "./game/mood";
import { createMoves } from "./game/moves";
import { EYE_HEIGHT, turnOf } from "./game/stance";
import { createHud } from "./hud";
import { loadAssets } from "./render/assets";
import { createFollowCamera } from "./render/followCamera";
import { lookNamed } from "./render/looks";
import { createPost } from "./render/post";
import { createQualityGovernor } from "./render/quality";
import { createSky } from "./render/sky";
import { createTownsperson } from "./render/townsperson";
import { createCourtyard } from "./world/courtyard";
import { colliders, SPAWN, walkColliders } from "./world/layout";

const STEP = 1 / 60;
const DUSK_SECONDS = 6;

const container = document.getElementById("app");
if (!container) throw new Error("#app missing");

// The scene is drawn to a multisampled HDR target, so the canvas needs no AA of its own.
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  depth: false,
  powerPreference: "high-performance",
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
container.appendChild(renderer.domElement);

// `?time=night` and `?at=x,z,heading` jump straight to a view, for screenshots and tuning.
const params = new URLSearchParams(location.search);
const at = params.get("at")?.split(",").map(Number) ?? [];
const spawn = at.length === 3 && at.every(Number.isFinite) ? at : [];

let state: PlayerState = {
  x: spawn[0] ?? SPAWN.x,
  z: spawn[1] ?? SPAWN.z,
  vx: 0,
  vz: 0,
  heading: spawn[2] ?? SPAWN.heading,
};
let previous = state;
let nightTarget = params.get("time") === "night" ? 1 : 0;
let night = nightTarget;

const assets = await loadAssets(renderer);
const sky = createSky();
// Polished brass needs something to reflect: a small blurred copy of the daytime sky.
sky.apply(moodAt(0), 0);
const skyOnly = new THREE.Scene();
skyOnly.add(sky.mesh);
const pmrem = new THREE.PMREMGenerator(renderer);
const metalSky = pmrem.fromScene(skyOnly, 0, 0.1, 10).texture;
pmrem.dispose();
const world = createCourtyard(assets, metalSky);
const character = createTownsperson(assets);
world.scene.add(sky.mesh);
world.addMover(character.root);
const follow = createFollowCamera(renderer.domElement, colliders, state.heading + Math.PI);
const post = createPost(renderer);
post.setLook(lookNamed(params.get("look")));
const quality = createQualityGovernor();
const held = trackHeldKeys(window);
const moves = createMoves(held, () => true);
let footBefore = 0;
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    // Otherwise it would scroll, or press whichever button was clicked last.
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  if (!e.repeat) moves.press(e.code);
});
const stepper = createFixedStepper(STEP);
const hud = createHud(() => {
  nightTarget = 1 - nightTarget;
  hud.setNight(nightTarget === 1);
});
hud.setNight(nightTarget === 1);

const bufferSize = new THREE.Vector2();
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * quality.scale);
  renderer.setSize(w, h);
  renderer.getDrawingBufferSize(bufferSize);
  post.resize(bufferSize.x, bufferSize.y);
  follow.camera.aspect = w / Math.max(1, h);
  follow.camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// Compile every shader before the first frame, rather than stuttering through them.
await post.prepare(world.scene, follow.camera);
document.getElementById("loading")?.remove();
let last = performance.now();
let time = 0;
renderer.setAnimationLoop((now: number) => {
  const elapsed = Math.max(0, now - last);
  last = now;
  const dt = Math.min(elapsed / 1000, 0.1);
  time += dt;

  const steps = stepper.advance(elapsed / 1000);
  for (let i = 0; i < steps; i++) {
    previous = state;
    footBefore = moves.body.y;
    const { intent, pace } = moves.step(0, STEP);
    state = stepPlayer(state, intent, pace, follow.yaw, walkColliders, STEP, {
      turn: turnOf(moves.body.stance, isRunning(held)),
      backsUp: moves.body.stance === "lie",
    });
  }
  // Draw between the last two simulation steps so motion is smooth at any refresh rate.
  const a = stepper.alpha;
  const drawn: PlayerState = {
    x: previous.x + (state.x - previous.x) * a,
    z: previous.z + (state.z - previous.z) * a,
    vx: previous.vx + (state.vx - previous.vx) * a,
    vz: previous.vz + (state.vz - previous.vz) * a,
    heading: previous.heading + (state.heading - previous.heading) * a,
  };

  const drift = dt / DUSK_SECONDS;
  night += Math.min(drift, Math.max(-drift, nightTarget - night));
  const mood = moodAt(night);
  const motion = moves.motion(state);
  character.root.position.y = footBefore + (moves.body.y - footBefore) * a;
  character.update(drawn, dt, motion);
  follow.update(drawn, dt, character.root.position.y, EYE_HEIGHT[moves.body.stance], motion.lean);
  sky.apply(mood, time);
  world.update(mood, time, character.root.position, bufferSize.y);

  renderer.info.reset();
  post.render(world.scene, follow.camera, mood, night);
  hud.frame(renderer.info, quality.scale);
  if (quality.sample(elapsed)) resize();
});
