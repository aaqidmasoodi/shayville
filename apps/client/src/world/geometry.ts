import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type ArchShape, type Placement, STALL, stalls } from "./layout";

/** Geometry that is simpler to build here than in Blender: cloth, distant palms, boxes. */
const UP = new THREE.Vector3(0, 1, 0);

/** Small seeded generator so scattered details are the same for everyone. */
export function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function archOutline(
  a: ArchShape,
  width: number,
  apex: number,
  base: number,
): THREE.Vector2[] {
  const half = width / 2;
  const rise = apex - a.spring;
  const points = [new THREE.Vector2(-half, base), new THREE.Vector2(-half, a.spring)];
  // Two arcs meeting at a point: each is struck from beyond the centre line.
  const radius = (half * half + rise * rise) / (2 * half);
  const sweep = Math.asin(Math.min(1, rise / radius));
  for (let i = 1; i <= 8; i++) {
    const t = (i / 8) * sweep;
    points.push(
      new THREE.Vector2(-half + radius - radius * Math.cos(t), a.spring + radius * Math.sin(t)),
    );
  }
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i];
    if (p) points.push(new THREE.Vector2(-p.x, p.y));
  }
  return points;
}

export function instances(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  places: readonly Placement[],
) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  places.forEach((p, i) => {
    q.setFromAxisAngle(UP, p.turn);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3().setScalar(p.scale));
    mesh.setMatrixAt(i, m);
  });
  return mesh;
}

export interface BoxSpec {
  center: THREE.Vector3;
  size: THREE.Vector3;
  turn: number;
  color: THREE.Color;
}

export function boxInstances(specs: readonly BoxSpec[], material: THREE.Material) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  // Shares materials with kit pieces, which are tinted per vertex; white leaves ours alone.
  box.setAttribute("color", new THREE.BufferAttribute(new Float32Array(24 * 3).fill(1), 3));
  const mesh = new THREE.InstancedMesh(box, material, specs.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  specs.forEach((s, i) => {
    m.compose(s.center, q.setFromAxisAngle(UP, s.turn), s.size);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, s.color);
  });
  return mesh;
}

export const lathe = (profile: readonly (readonly [number, number])[], segments: number) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );

type Corners = readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];

/** A sagging cloth between four corners (a-b is one edge, d-c the opposite one). */
function cloth(
  [a, b, c, d]: Corners,
  sag: number,
  colors: readonly [string, string],
  stripes: number,
) {
  const nu = stripes * 2;
  const nv = 6;
  const positions: number[] = [];
  const tints: number[] = [];
  const sway: number[] = [];
  const index: number[] = [];
  const tint = colors.map((v) => new THREE.Color(v));
  const p = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const push = (u: number, v: number, color: THREE.Color) => {
    p.lerpVectors(a, b, u).lerp(edge.lerpVectors(d, c, u), v);
    const belly = 16 * u * (1 - u) * v * (1 - v);
    const free = 4 * v * (1 - v);
    positions.push(p.x, p.y - sag * (belly * 0.6 + free * 0.4), p.z);
    sway.push(0.15 * sag * belly);
    tints.push(color.r, color.g, color.b);
  };
  // Stripes own their vertices so their edges stay crisp.
  for (let i = 0; i < nu; i++) {
    const color = tint[Math.floor(i / 2) % 2] ?? new THREE.Color();
    const base = positions.length / 3;
    for (let j = 0; j <= nv; j++) {
      push(i / nu, j / nv, color);
      push((i + 1) / nu, j / nv, color);
    }
    for (let j = 0; j < nv; j++) {
      const o = base + j * 2;
      index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
  g.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A market stall's striped roof and the valance along its front. */
export function stallAwning(colors: readonly [string, string]): THREE.BufferGeometry {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const w = STALL.width / 2 + 0.2;
  const front = STALL.roof;
  const back = front + 0.35;
  const roof: Corners = [
    v(-w, back, -0.85),
    v(w, back, -0.85),
    v(w, front, 1.15),
    v(-w, front, 1.15),
  ];
  const valance: Corners = [
    v(-w, front, 1.15),
    v(w, front, 1.15),
    v(w, front - 0.28, 1.17),
    v(-w, front - 0.28, 1.17),
  ];
  return mergeGeometries([cloth(roof, 0.16, colors, 7), cloth(valance, 0, colors, 7)]);
}

/** Every awning and shade sail, merged into one draw call. */
export function allCloth(): THREE.BufferGeometry {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const parts: THREE.BufferGeometry[] = [];
  for (const s of stalls) {
    const place = new THREE.Matrix4().makeRotationY(s.turn).setPosition(s.x, 0, s.z);
    parts.push(stallAwning(s.cloth).applyMatrix4(place));
  }
  const alley: [number, readonly [string, string]][] = [
    [16.5, ["#a8322a", "#a8322a"]],
    [20.8, ["#c98a22", "#c98a22"]],
    [24, ["#23706e", "#ecd9b0"]],
    [28, ["#7b3560", "#7b3560"]],
  ];
  for (const [z, colors] of alley) {
    const corners: Corners = [
      v(-6.85, 5.2, z),
      v(-6.85, 5.5, z + 2.2),
      v(-3.65, 4.8, z + 2.4),
      v(-3.65, 5.1, z + 0.2),
    ];
    parts.push(cloth(corners, 0.6, colors, 4));
  }
  // Two big shade sails over the corners of the court.
  parts.push(
    cloth(
      [v(-13.7, 6.1, -2), v(-13.7, 6.1, -10.2), v(-6.5, 5.2, -10.2), v(-8.5, 5, -5)],
      0.8,
      ["#ecd9b0", "#d08a3c"],
      5,
    ),
    cloth(
      [v(13.7, 6.1, 4.2), v(13.7, 6.1, 10.2), v(5.5, 5.2, 10.2), v(8.4, 5, 6.4)],
      0.8,
      ["#a8322a", "#ecd9b0"],
      5,
    ),
  );
  return mergeGeometries(parts);
}

export function frondGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const count = 15;
  for (let i = 0; i < count; i++) {
    const g = new THREE.PlaneGeometry(0.62, 3, 2, 6);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, 1.5);
    const p = g.getAttribute("position");
    const droop = 0.75 + (i % 3) * 0.35;
    for (let k = 0; k < p.count; k++) {
      const t = p.getZ(k) / 3;
      const rib = Math.abs(p.getX(k)) < 1e-6 ? 0.1 : 0;
      const taper = Math.max(0, Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88))) ** 0.6;
      p.setX(k, p.getX(k) * taper);
      p.setY(k, 0.9 * t * (1.6 - droop) - droop * 1.7 * t * t + rib);
      p.setZ(k, p.getZ(k) * (1 - 0.18 * droop * t));
    }
    g.rotateY((i / count) * Math.PI * 2 + (i % 2) * 0.2);
    g.translate(0, 5.25, 0);
    parts.push(g);
  }
  const merged = mergeGeometries(parts);
  merged.computeVertexNormals();
  return merged;
}

export function trunkGeometry() {
  const profile: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    profile.push([0.24 - 0.08 * t + (i % 2) * 0.035, t * 5.3]);
  }
  return lathe(profile, 9);
}
