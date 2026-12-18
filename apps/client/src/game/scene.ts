import * as THREE from "three";

/** Placeholder courtyard: ground, sun, a few blocks standing in for buildings. */
export function createWorld() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f2d9a8");
  scene.fog = new THREE.Fog("#f2d9a8", 30, 90);

  scene.add(new THREE.HemisphereLight("#fff4dc", "#8a6a4a", 1.2));
  const sun = new THREE.DirectionalLight("#ffe2b0", 2);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshLambertMaterial({ color: "#d8b98a" }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // One shared geometry + material, instanced: the habit we want from day one.
  const wallMaterial = new THREE.MeshLambertMaterial({ color: "#e8d3b0" });
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMaterial, 12);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const h = 4 + (i % 3) * 2;
    m.compose(
      new THREE.Vector3(Math.cos(angle) * 18, h / 2, Math.sin(angle) * 18),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle),
      new THREE.Vector3(4, h, 6),
    );
    blocks.setMatrixAt(i, m);
  }
  scene.add(blocks);

  const player = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.4, 1, 4, 8),
    new THREE.MeshLambertMaterial({ color: "#2f6f8f" }),
  );
  player.position.y = 0.9;
  scene.add(player);

  return { scene, player };
}
