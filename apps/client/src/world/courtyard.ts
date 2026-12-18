import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Mood } from "../game/mood";
import type { Assets } from "../render/assets";
import { createSunlight } from "../render/sunlight";
import { bakeOcclusion, surface, surfaceMaterial } from "../render/surface";
import {
  allCloth,
  archOutline,
  type BoxSpec,
  boxInstances,
  frondGeometry,
  instances,
  lathe,
  seeded,
  trunkGeometry,
} from "./geometry";
import {
  ARCADE_ARCH,
  arches,
  BLOCK_SURFACE,
  type Block,
  BOARD,
  blocks,
  colliders,
  cornices,
  doors,
  doorways,
  FOUNTAIN,
  HALF_X,
  jars,
  lamps,
  merlons,
  type Placement,
  palms,
  roofed,
  STALL,
  type Stall,
  sacks,
  stalls,
  windows,
} from "./layout";

const UP = new THREE.Vector3(0, 1, 0);

/** Transform for something sitting at a local spot on a stall. */
function onStall(s: Stall, x: number, y: number, z: number, turn = 0, scale = 1): THREE.Matrix4 {
  const local = new THREE.Vector3(x, y, z).applyAxisAngle(UP, s.turn);
  return new THREE.Matrix4().compose(
    local.add(new THREE.Vector3(s.x, 0, s.z)),
    new THREE.Quaternion().setFromAxisAngle(UP, s.turn + turn),
    new THREE.Vector3().setScalar(scale),
  );
}

/** Decides what lies on every counter. Returns matrices per prop, so each is one draw call. */
function layOutGoods() {
  const random = seeded(41);
  const props = new Map<string, THREE.Matrix4[]>();
  const heaps: { m: THREE.Matrix4; color: THREE.Color }[] = [];
  const bolts: { m: THREE.Matrix4; color: THREE.Color }[] = [];
  const put = (name: string, m: THREE.Matrix4) => {
    const list = props.get(name) ?? [];
    list.push(m);
    props.set(name, list);
  };
  const top = STALL.counter + 0.065;
  const spin = () => random() * Math.PI * 2;

  for (const s of stalls) {
    if (s.goods === "fruit") {
      for (let i = 0; i < 5; i++) {
        const x = -1.12 + i * 0.56;
        put("wicker_basket_01", onStall(s, x, top, 0.12, 0, 1.35));
        const fruit = i % 2 ? "food_apple_01" : "food_pomegranate_01";
        // Two loose layers and one on top, inside the basket's rim.
        for (let k = 0; k < 17; k++) {
          const layer = k < 9 ? 0 : k < 15 ? 1 : 2;
          const columns = layer === 0 ? 3 : layer === 1 ? 3 : 2;
          const n = layer === 0 ? k : layer === 1 ? k - 9 : k - 15;
          const px = ((n % columns) - (columns - 1) / 2) * 0.115 + (random() - 0.5) * 0.02;
          const rows = layer === 0 ? 3 : layer === 1 ? 2 : 1;
          const pz = (Math.floor(n / columns) - (rows - 1) / 2) * 0.105 + (random() - 0.5) * 0.02;
          const size = 0.85 + random() * 0.2;
          put(fruit, onStall(s, x + px, top + 0.03 + layer * 0.075, 0.12 + pz, spin(), size));
        }
      }
      put("wicker_basket_02", onStall(s, -0.7, top, -0.27, 0.4, 0.95));
      put("wicker_basket_02", onStall(s, 0.8, top, -0.27, -0.3, 0.95));
    } else if (s.goods === "spices") {
      const spices = ["#b5391f", "#d99a1c", "#7c4a1e", "#6d7a2a", "#c9722a", "#8e2a35", "#d8c08a"];
      for (let i = 0; i < 13; i++) {
        const row = i < 7 ? 0 : 1;
        const x = row === 0 ? -1.14 + i * 0.38 : -0.95 + (i - 7) * 0.38;
        const z = row === 0 ? 0.24 : -0.16;
        put("wooden_bowl_01", onStall(s, x, top, z, spin(), 1.05));
        const color = new THREE.Color(spices[(i * 3) % spices.length]);
        heaps.push({ m: onStall(s, x, top + 0.045, z, spin()), color });
      }
    } else if (s.goods === "brass") {
      const row: [string, number, number, number][] = [
        ["brass_pot_01", -1.1, 0.05, 1.15],
        ["brass_vase_03", -0.75, 0.25, 1.7],
        ["brass_pot_02", -0.42, 0.12, 1],
        ["brass_vase_01", -0.1, -0.15, 0.9],
        ["brass_goblets", 0.28, 0.18, 0.8],
        ["brass_vase_03", 0.62, -0.15, 2.2],
        ["brass_pot_01", 0.88, 0.16, 0.85],
        ["brass_pot_02", 1.2, 0, 0.8],
        ["brass_vase_01", 1.15, -0.28, 0.75],
      ];
      for (const [name, x, z, scale] of row) put(name, onStall(s, x, top, z, spin(), scale));
    } else if (s.goods === "cloth") {
      const dyes = ["#28507e", "#a8322a", "#d9a441", "#2f7f80", "#7b3560", "#ecd9b0", "#5d7a34"];
      for (let i = 0; i < 6; i++) {
        const layers = 2 + Math.floor(random() * 4);
        for (let k = 0; k < layers; k++) {
          const m = onStall(
            s,
            -1.1 + i * 0.44,
            top + 0.035 + k * 0.071,
            0.05,
            (random() - 0.5) * 0.12,
          );
          bolts.push({ m, color: new THREE.Color(dyes[Math.floor(random() * dyes.length)]) });
        }
      }
    } else {
      for (let i = 0; i < 6; i++) {
        const x = -1.1 + i * 0.44;
        if (i % 2) put("planter_pot_clay", onStall(s, x, top, 0.12, spin(), 1.1));
        else put("jar", onStall(s, x, top, 0.05, spin(), 0.5 + 0.08 * i));
      }
    }
  }
  return { props, heaps, bolts };
}

function coloredInstances(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly { m: THREE.Matrix4; color: THREE.Color }[],
) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  items.forEach((item, i) => {
    mesh.setMatrixAt(i, item.m);
    mesh.setColorAt(i, item.color);
  });
  return mesh;
}

/** Shatranj men in the opening array. Boards of the time weren't chequered. */
function shatranjMen() {
  const profile = [
    [0, 0],
    [0.036, 0],
    [0.03, 0.02],
    [0.02, 0.05],
    [0.024, 0.07],
    [0, 0.085],
  ] as const;
  const mesh = new THREE.InstancedMesh(lathe(profile, 8), surfaceMaterial({}), 32);
  const m = new THREE.Matrix4();
  const red = new THREE.Color("#a32a1e");
  const green = new THREE.Color("#1f3d2c");
  const heights = [1.25, 1.15, 1.1, 1.6, 1.4, 1.1, 1.15, 1.25];
  for (let i = 0; i < 32; i++) {
    const file = i % 8;
    const isRed = i < 16;
    const isPawn = i % 16 >= 8;
    const rank = isRed ? (isPawn ? 1 : 0) : isPawn ? 6 : 7;
    m.makeScale(1, isPawn ? 0.75 : (heights[file] ?? 1), 1).setPosition(
      BOARD.x + (file - 3.5) * BOARD.square,
      BOARD.y,
      BOARD.z + (rank - 3.5) * BOARD.square,
    );
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, isRed ? red : green);
  }
  return mesh;
}

/** Rooftops beyond the walls, and the palace's green dome on the skyline. */
function backdrop(): THREE.Object3D[] {
  const random = seeded(786);
  const specs: BoxSpec[] = [];
  const tones = ["#d2ad7c", "#c99a66", "#dcc096", "#bd8c5c"];
  while (specs.length < 130) {
    const a = random() * Math.PI * 2;
    const r = 34 + random() * 85;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const size = new THREE.Vector3(6 + random() * 8, 4 + random() * 5 + r * 0.05, 6 + random() * 8);
    if (x > -27 && x < 37 && z > -25 && z < 45) continue;
    specs.push({
      center: new THREE.Vector3(x, size.y / 2, z),
      size,
      turn: (random() - 0.5) * 0.5,
      color: new THREE.Color(tones[Math.floor(random() * 4)]),
    });
  }
  const palace = new THREE.Vector3(-24, 0, -84);
  const tier = (y: number, w: number, h: number, color: string) =>
    specs.push({
      center: palace.clone().setY(y),
      size: new THREE.Vector3(w, h, w),
      turn: 0.3,
      color: new THREE.Color(color),
    });
  tier(13, 26, 26, "#dcc096");
  tier(28, 17, 5, "#c99a66");
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(8.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    surfaceMaterial({ color: "#3f7d5c" }),
  );
  dome.scale.y = 1.25;
  dome.position.copy(palace).setY(30.4);
  const farPalms: Placement[] = [];
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI * 2;
    const r = 48 + random() * 30;
    farPalms.push({
      x: Math.cos(a) * r,
      y: 3 + random() * 3,
      z: Math.sin(a) * r,
      turn: a,
      scale: 1.4 + random() * 0.6,
    });
  }
  const leaf = surfaceMaterial({ color: "#56692f", side: THREE.DoubleSide });
  return [
    boxInstances(specs, surfaceMaterial({})),
    dome,
    instances(trunkGeometry(), surfaceMaterial({ color: "#7a5a3a" }), farPalms),
    instances(frondGeometry(), leaf, farPalms),
  ];
}

function createWater(radius: number) {
  const uniforms = {
    uTime: surface.uTime,
    uSky: { value: new THREE.Color() },
    uGlint: { value: new THREE.Color() },
    uLightDir: { value: new THREE.Vector3() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vPos;
      uniform float uTime;
      uniform vec3 uSky, uGlint, uLightDir;
      void main() {
        float r = length(vPos.xz);
        float a = cos(r * 16.0 - uTime * 5.0) * 0.09 * exp(-r * 0.7);
        vec2 slope = vPos.xz / max(r, 0.05) * a;
        slope += 0.035 * vec2(sin(vPos.x * 9.0 + uTime * 1.7), cos(vPos.z * 11.0 - uTime * 1.3));
        vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 v = normalize(cameraPosition - vPos);
        float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 deep = vec3(0.03, 0.13, 0.14) * (0.2 + uSky.b);
        vec3 c = mix(deep, uSky, fresnel);
        c += uGlint * pow(max(dot(reflect(-v, n), uLightDir), 0.0), 180.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const geometry = new THREE.CircleGeometry(radius, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8);
  return { mesh: new THREE.Mesh(geometry, material), uniforms };
}

function createDust() {
  const random = seeded(7);
  const seeds = Float32Array.from({ length: 260 * 3 }, random);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const uniforms = {
    uTime: surface.uTime,
    uColor: { value: new THREE.Color() },
    uScale: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime, uScale;
      varying float vA;
      void main() {
        vec3 p = vec3(position.x * 27.0 - 13.5, position.y * 6.0, position.z * 20.0 - 10.0);
        float s = position.x * 40.0;
        p += 1.4 * vec3(sin(uTime * 0.13 + s), 0.5 * sin(uTime * 0.21 + s * 1.7), cos(uTime * 0.11 + s * 2.3));
        vec4 v = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * v;
        gl_PointSize = clamp(uScale * 0.022 / max(-v.z, 0.1), 1.0, 7.0);
        vA = (0.5 + 0.5 * sin(uTime * 0.9 + s * 3.0))
          * smoothstep(0.5, 2.0, -v.z) * (1.0 - smoothstep(10.0, 24.0, -v.z));
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vA;
      void main() {
        float d = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(uColor * d * vA, 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, uniforms };
}

export function createCourtyard(assets: Assets, metalSky: THREE.Texture) {
  const { details, kit, props } = assets;
  const scene = new THREE.Scene();
  const fog = new THREE.Fog("#ffffff", 35, 190);
  scene.fog = fog;
  bakeOcclusion(colliders, roofed, new THREE.Vector4(-24, -20, 56, 56));

  const add = (mesh: THREE.Mesh, casts = true) => {
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };

  // --- Architecture ---
  const groundPlane = new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2);
  const paving = surfaceMaterial(
    { color: "#cfac7c" },
    { detail: details.paving, strength: 1, flat: true },
  );
  const ground = new THREE.Mesh(groundPlane, paving);
  ground.renderOrder = 2; // After everything standing on it, so covered pixels cost nothing.
  add(ground, false);

  // One material per surface, shared by plain blocks and kit pieces alike.
  const surfaces = {
    brick: surfaceMaterial({ vertexColors: true }, { detail: details.brick, strength: 0.85 }),
    plaster: surfaceMaterial({ vertexColors: true }, { detail: details.plaster, strength: 0.9 }),
    stone: surfaceMaterial(
      { vertexColors: true },
      { detail: details.plaster, strength: 0.9, round: true },
    ),
    marble: surfaceMaterial(
      { vertexColors: true },
      { detail: details.marble, strength: 1, round: true },
    ),
    wood: surfaceMaterial({ vertexColors: true }, { detail: details.wood, strength: 0.75 }),
    bark: surfaceMaterial(
      { vertexColors: true },
      { detail: details.bark, strength: 0.6, round: true },
    ),
    cloth: surfaceMaterial(
      { vertexColors: true },
      { detail: details.fabric, strength: 0.6, round: true },
    ),
  };
  const kitMaterials: Record<string, THREE.Material> = {
    ...surfaces,
    clay: surfaces.stone,
    rope: surfaces.cloth,
    metal: surfaceMaterial({ vertexColors: true }),
    leaf: surfaceMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  };
  /** Place a kit piece everywhere it's needed: one draw call per surface. */
  const place = (
    piece: string,
    places: readonly Placement[],
    casts: (surface: string) => boolean = () => true,
  ) => {
    const parts = kit.get(piece);
    if (!parts) throw new Error(`kit.glb has no "${piece}"`);
    for (const [surface, geometry] of parts) {
      const material = kitMaterials[surface];
      if (!material) throw new Error(`no material for kit surface "${surface}"`);
      add(instances(geometry, material, places), casts(surface));
    }
  };

  const toSpec = (b: Block): BoxSpec => {
    // Sunk foundations stop sunlight leaking under walls in the shadow map.
    const bottom = b.minY === 0 ? -0.5 : b.minY;
    return {
      center: new THREE.Vector3(
        (b.minX + b.maxX) / 2,
        (bottom + b.maxY) / 2,
        (b.minZ + b.maxZ) / 2,
      ),
      size: new THREE.Vector3(b.maxX - b.minX, b.maxY - bottom, b.maxZ - b.minZ),
      turn: 0,
      color: new THREE.Color(b.color),
    };
  };
  for (const surface of ["brick", "plaster", "wood", "bark", "cloth"] as const) {
    const group = blocks.filter((b) => (BLOCK_SURFACE[b.color] ?? "cloth") === surface);
    const plain = boxInstances(group.map(toSpec), surfaces[surface]);
    plain.renderOrder = 1; // Walls mostly stand behind the kit pieces.
    add(plain);
  }

  // The carved plaster is too fine to matter in shadow; the brick behind it casts for both.
  const coreOnly = (surface: string) => surface === "brick";
  place("arcade", arches, coreOnly);
  place("portal", [{ x: HALF_X, y: 0, z: 0, turn: -Math.PI / 2, scale: 1 }], coreOnly);
  place("cornice", cornices, () => false);
  place("merlon", merlons);
  place("window", windows, () => false);
  place("doorway", doorways, () => false);
  place("door", doors, () => false);

  // --- Fountain ---
  const { radius, height } = FOUNTAIN;
  place("fountain", [{ x: 0, y: 0, z: 0, turn: 0, scale: 1 }]);
  const water = createWater(radius - 0.31);
  water.mesh.position.y = height - 0.1;
  const upperWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.66, 32).rotateX(-Math.PI / 2),
    water.mesh.material,
  );
  upperWater.position.y = 1.235;
  scene.add(water.mesh, upperWater);

  // --- Props ---
  place("stall", stalls);
  place("palm", palms);
  place("jar", jars);
  place("sack", sacks);
  add(shatranjMen());

  const goods = layOutGoods();
  const brassMaterials: THREE.MeshStandardMaterial[] = [];
  const placeProp = (name: string, matrices: readonly THREE.Matrix4[]) => {
    const parts = props.get(name);
    if (!parts) throw new Error(`props.glb has no "${name}"`);
    for (const { geometry, material } of parts) {
      // The lantern's glass would hide the flame we draw inside it.
      if (/glass|flame/.test(material.name)) continue;
      let used: THREE.Material;
      if (name.startsWith("brass")) {
        // Metal is nearly all reflection, so it alone gets the costlier material.
        const metal = material.clone();
        metal.envMap = metalSky;
        metal.color.set("#ffc27a");
        metal.transparent = false;
        brassMaterials.push(metal);
        used = metal;
      } else {
        used = surfaceMaterial({
          map: material.map,
          normalMap: material.normalMap,
          // Scanned in neutral light, so wicker and fruit read too dark under awnings.
          color: new THREE.Color().setScalar(1.6),
        });
      }
      const mesh = new THREE.InstancedMesh(geometry, used, matrices.length);
      matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m);
      });
      add(mesh, !name.startsWith("food"));
    }
  };
  for (const [name, matrices] of goods.props) {
    if (name !== "jar") placeProp(name, matrices);
  }
  const jarGeometry = kit.get("jar")?.get("clay");
  if (jarGeometry) {
    const small = (goods.props.get("jar") ?? []).map((m) => ({
      m,
      color: new THREE.Color("#ffffff"),
    }));
    add(coloredInstances(jarGeometry, surfaces.stone, small));
  }
  const heap = lathe(
    [
      [0.125, 0],
      [0.11, 0.02],
      [0.07, 0.065],
      [0.03, 0.105],
      [0, 0.115],
    ],
    20,
  );
  add(
    coloredInstances(
      heap,
      surfaceMaterial({ side: THREE.DoubleSide }, { detail: details.plaster, round: true }),
      goods.heaps,
    ),
    false,
  );
  add(
    coloredInstances(
      new RoundedBoxGeometry(0.38, 0.07, 0.6, 3, 0.03),
      surfaceMaterial({}, { detail: details.fabric, strength: 0.6, round: true }),
      goods.bolts,
    ),
  );
  const canvas = surfaceMaterial(
    { vertexColors: true, side: THREE.DoubleSide },
    { detail: details.fabric, strength: 0.5, sway: true },
  );
  add(new THREE.Mesh(allCloth(), canvas));
  scene.add(...backdrop());

  // --- Windows: some stay dark at night; not everyone is home ---
  const paneShape = { ...ARCADE_ARCH, spring: 0.95 };
  const pane = new THREE.ShapeGeometry(
    new THREE.Shape(archOutline(paneShape, 0.9, 1.5, 0)),
  ).translate(0, 0, 0.006);
  const random = seeded(99);
  const lit: Placement[] = [];
  const unlit: Placement[] = [];
  for (const w of windows) (random() < 0.62 ? lit : unlit).push(w);
  const windowGlow = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const windowDark = new THREE.MeshBasicMaterial({ color: "#1c120c", side: THREE.DoubleSide });
  scene.add(instances(pane, windowGlow, lit), instances(pane, windowDark, unlit));

  // --- Oil lamps. The count stays fixed: changing it would recompile every shader ---
  const lampGlow = new THREE.MeshBasicMaterial();
  const bulbs = lamps.map((l) => ({ ...l, turn: 0, scale: 1 }));
  scene.add(instances(new THREE.SphereGeometry(0.045, 10, 8).scale(1, 1.5, 1), lampGlow, bulbs));
  const lanternScale = 1.5;
  placeProp(
    "brass_diya_lantern",
    lamps.map((l) =>
      new THREE.Matrix4()
        .makeScale(lanternScale, lanternScale, lanternScale)
        .setPosition(l.x, l.y - 0.1, l.z),
    ),
  );
  const chain = new THREE.CylinderGeometry(0.008, 0.008, 0.85, 5).translate(0, 0.85, 0);
  add(instances(chain, surfaceMaterial({ color: "#8a6a35" }), bulbs), false);
  const lampLights = lamps.map((l) => {
    const light = new THREE.PointLight("#ffaa5c", 0, 13, 2);
    light.position.set(l.x, l.y - 0.1, l.z);
    scene.add(light);
    return light;
  });

  // --- Sun/moon and sky fill ---
  const fill = new THREE.HemisphereLight();
  const sun = createSunlight(scene);
  const key = sun.light;
  scene.add(fill);

  const dust = createDust();
  scene.add(dust.points);

  // Nothing added after this point is part of the fixed scenery.
  sun.setScenery(scene);

  return {
    scene,
    /** Give something that moves its own shadow, redrawn every frame. */
    addMover: (o: THREE.Object3D) => {
      scene.add(o);
      sun.addMover(o);
    },
    update(mood: Mood, time: number, focus: THREE.Vector3, viewportHeight: number) {
      surface.uTime.value = time;
      fog.color.setRGB(...mood.horizon).multiplyScalar(0.8);

      key.color.setRGB(...mood.light);
      key.intensity = mood.lightIntensity;
      sun.update(mood.lightDir, focus);
      fill.color.setRGB(...mood.skyFill);
      fill.groundColor.setRGB(...mood.groundFill);
      fill.intensity = mood.fillIntensity;
      for (const m of brassMaterials) m.envMapIntensity = 0.06 + 0.2 * mood.lightIntensity;

      const flicker = 1 + 0.05 * Math.sin(time * 9) + 0.04 * Math.sin(time * 23.7);
      lampLights.forEach((light, i) => {
        const wobble = 1 + 0.06 * Math.sin(time * (7 + i) + i * 2);
        light.intensity = (lamps[i]?.power ?? 0) * mood.lamps * flicker * wobble;
      });
      lampGlow.color.setRGB(1, 0.6, 0.28).multiplyScalar(1.5 + 7 * mood.lamps * flicker);
      const glow = Math.max(0, (mood.lamps - 0.3) / 0.7);
      windowGlow.color.setRGB(0.03 + 2.1 * glow, 0.02 + 0.92 * glow, 0.012 + 0.26 * glow);

      water.uniforms.uSky.value.setRGB(...mood.horizon).lerp(fill.color, 0.4);
      water.uniforms.uGlint.value.copy(key.color).multiplyScalar(mood.lightIntensity * 1.5);
      water.uniforms.uLightDir.value.set(...mood.lightDir);
      dust.uniforms.uColor.value.copy(key.color).multiplyScalar(0.12 * mood.lightIntensity);
      dust.uniforms.uScale.value = viewportHeight;
    },
  };
}
