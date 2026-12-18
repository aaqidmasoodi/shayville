import * as THREE from "three";
import type { Thing } from "../worldgen/pieces";
import type { Models } from "./models";
import { tintOf } from "./thingsView";

/**
 * One thing drawn by itself, because it moves. Still instanced like everything else, so it
 * uses shaders that are already built.
 */
export function createLoner(scene: THREE.Scene, { models }: Models, thing: Thing) {
  const m = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3().setScalar(thing.scale);
  const meshes = (models.get(thing.kind) ?? [])
    .filter((p) => p.from <= 0)
    .map(({ geometry, material }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, 1);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(tintOf(thing)), 3);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    });
  return {
    meshes,
    place(x: number, y: number, z: number, turn: THREE.Quaternion) {
      m.compose(at.set(x, y, z), turn, size);
      for (const mesh of meshes) {
        mesh.setMatrixAt(0, m);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    setVisible(on: boolean) {
      for (const mesh of meshes) mesh.visible = on;
    },
    remove() {
      for (const mesh of meshes) {
        scene.remove(mesh);
        mesh.dispose();
      }
    },
  };
}
