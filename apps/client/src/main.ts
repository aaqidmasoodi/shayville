import * as THREE from "three";
import { moveIntentFromKeys, trackHeldKeys } from "./game/input";
import { createFixedStepper } from "./game/loop";
import { createWorld } from "./game/scene";

const WALK_SPEED = 4; // metres per second
const STEP = 1 / 60;

const container = document.getElementById("app");
if (!container) throw new Error("#app missing");

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
const { scene, player } = createWorld();
const held = trackHeldKeys(window);
const stepper = createFixedStepper(STEP);
const clock = new THREE.Clock();
const cameraOffset = new THREE.Vector3(0, 6, 10);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  const steps = stepper.advance(clock.getDelta());
  for (let i = 0; i < steps; i++) {
    const intent = moveIntentFromKeys(held);
    player.position.x += intent.x * WALK_SPEED * STEP;
    player.position.z -= intent.z * WALK_SPEED * STEP;
  }
  camera.position.copy(player.position).add(cameraOffset);
  camera.lookAt(player.position);
  renderer.render(scene, camera);
});
