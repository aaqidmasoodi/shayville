import * as THREE from "three";
import type { Box } from "../game/collision";
import type { Rgb } from "../game/mood";

/**
 * The sun (or moon) with two shadow maps. Scenery is drawn once into a large fixed map
 * and only redrawn when the light moves; whatever moves gets a small map of its own,
 * redrawn each frame. Cheaper than one shared map, and fixed shadows can't shimmer.
 */
const SCENERY: Pick<Box, "minX" | "maxX" | "minZ" | "maxZ"> = {
  minX: -19,
  maxX: 28,
  minZ: -16,
  maxZ: 32,
};
const MOVER_REACH = 1.6;
const DISTANCE = 150;
const HURRIED_FRAMES = 40;
const UP = new THREE.Vector3(0, 1, 0);

/** Teach every lit shader to multiply the second light's shadow into the first. */
function combineShadows() {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const sample =
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]+;/;
  const found = chunk.match(sample)?.[0];
  if (!found) throw new Error("three's light shader changed; update combineShadows()");
  const second = found
    .replaceAll("[ i ]", "[ 1 ]")
    .replaceAll("directionalLightShadow.", "moverShadow.");
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(
    found,
    `${found}
    #if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHT_SHADOWS > 1
      DirectionalLightShadow moverShadow = directionalLightShadows[ 1 ];
      ${second}
    #endif`,
  );
}
combineShadows();

function shadowLight(size: number, reach: number) {
  const light = new THREE.DirectionalLight();
  light.castShadow = true;
  light.shadow.autoUpdate = false;
  light.shadow.mapSize.set(size, size);
  light.shadow.bias = -0.0004;
  light.shadow.radius = 2.5;
  const c = light.shadow.camera;
  c.left = -reach;
  c.right = reach;
  c.top = reach;
  c.bottom = -reach;
  c.near = 1;
  c.far = DISTANCE * 2;
  return light;
}

/** `reach`: for an open world, shadow this far round the player instead of a fixed scene. */
export function createSunlight(scene: THREE.Scene, openReach?: number) {
  const reach =
    openReach ?? Math.hypot(SCENERY.maxX - SCENERY.minX, SCENERY.maxZ - SCENERY.minZ) / 2;
  const light = shadowLight(4096, reach);
  light.shadow.normalBias = 0.05;
  light.target.position.set(
    (SCENERY.minX + SCENERY.maxX) / 2,
    0,
    (SCENERY.minZ + SCENERY.maxZ) / 2,
  );
  // Adds no light of its own; only its shadow map is used.
  const mover = shadowLight(512, MOVER_REACH);
  mover.intensity = 0;
  mover.shadow.normalBias = 0.02;
  scene.add(light, light.target, mover, mover.target);

  const scenery: THREE.Object3D[] = [];
  const movers: THREE.Object3D[] = [];
  const drawnFor = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const aim = new THREE.Vector3();
  let sceneryTurn = false;
  let isStale = false;
  let sinceScenery = 0;
  /** Nothing has been drawn yet, so don't wait. */
  let hasDrawn = false;
  let isNew = true;
  const centre = light.target.position.clone();
  const snapped = (from: THREE.Vector3, texel: number, out: THREE.Vector3) => {
    const step = (axis: THREE.Vector3) => Math.round(from.dot(axis) / texel) * texel;
    out
      .copy(dir)
      .multiplyScalar(from.dot(dir))
      .addScaledVector(right, step(right))
      .addScaledVector(up, step(up));
  };

  const setCasting = (list: readonly THREE.Object3D[], casts: boolean) => {
    for (const o of list) o.castShadow = casts;
  };
  const collect = (root: THREE.Object3D, list: THREE.Object3D[]) =>
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.castShadow) list.push(o);
    });

  return {
    light,
    /** New scenery has appeared near the player. */
    redraw() {
      isStale = true;
      isNew = !hasDrawn;
    },
    addScenery: (o: THREE.Object3D) => scenery.push(o),
    removeScenery(o: THREE.Object3D) {
      const i = scenery.indexOf(o);
      if (i >= 0) scenery.splice(i, 1);
    },
    setScenery: (root: THREE.Object3D) => collect(root, scenery),
    addMover: (root: THREE.Object3D) => collect(root, movers),
    removeMover(root: THREE.Object3D) {
      root.traverse((o) => {
        const i = movers.indexOf(o);
        if (i >= 0) movers.splice(i, 1);
      });
    },
    /** `isCalm`: the light is only creeping along, so shadows needn't keep up every frame. */
    update(lightDir: Rgb, focus: THREE.Vector3, isCalm = false) {
      dir.set(...lightDir);
      // The mover's map follows it in whole shadow pixels, so its edges hold still.
      right.crossVectors(UP, dir).normalize();
      up.crossVectors(dir, right);
      if (openReach) {
        // Follow the player in strides, each a whole number of shadow pixels.
        if (centre.distanceTo(focus) > openReach * 0.2) {
          centre.copy(focus);
          isStale = true;
        }
        snapped(centre, (2 * openReach) / light.shadow.mapSize.x, light.target.position);
      }
      light.position.copy(dir).multiplyScalar(DISTANCE).add(light.target.position);
      aim.copy(focus).setY(focus.y + 0.9);
      snapped(aim, (2 * MOVER_REACH) / mover.shadow.mapSize.x, mover.target.position);
      mover.position.copy(dir).multiplyScalar(DISTANCE).add(mover.target.position);

      // One pass draws one set of casters, so at dusk the two maps take alternate frames.
      const moved = drawnFor.distanceToSquared(dir) > 1e-9;
      const isDue = ++sinceScenery > (isCalm && !isNew ? HURRIED_FRAMES : 0);
      sceneryTurn = (moved || isStale) && !sceneryTurn && isDue;
      if (sceneryTurn) {
        drawnFor.copy(dir);
        isStale = false;
        sinceScenery = 0;
        hasDrawn = true;
        isNew = false;
      }
      setCasting(scenery, sceneryTurn);
      setCasting(movers, !sceneryTurn);
      light.shadow.needsUpdate = sceneryTurn;
      mover.shadow.needsUpdate = !sceneryTurn;
    },
  };
}
