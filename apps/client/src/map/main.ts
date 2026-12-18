import { RUN_SPEED } from "../game/controller";
import { isWater, type Land } from "../worldgen/land";
import { seedFromText } from "../worldgen/noise";
import type { Place, Road } from "../worldgen/places";
import { createWorld, type World as Grown } from "../worldgen/world";

/** A 2D view of a generated world. Uses the same generator as the 3D game. */
const LANDS: Record<Land, { name: string; color: readonly [number, number, number] }> = {
  river: { name: "River", color: [31, 111, 120] },
  lake: { name: "Lake", color: [40, 124, 132] },
  sea: { name: "Sea", color: [24, 84, 100] },
  farmland: { name: "Farmland", color: [154, 163, 84] },
  palms: { name: "Palm groves", color: [96, 124, 58] },
  marsh: { name: "Marsh", color: [98, 138, 106] },
  meadow: { name: "Meadow", color: [140, 170, 86] },
  woodland: { name: "Woodland", color: [78, 110, 56] },
  grassland: { name: "Grassland", color: [196, 186, 112] },
  scrub: { name: "Scrubland", color: [190, 166, 112] },
  goldenDunes: { name: "Golden dunes", color: [232, 190, 116] },
  redDunes: { name: "Red dunes", color: [210, 128, 74] },
  saltFlat: { name: "Salt flat", color: [238, 230, 212] },
  stoneDesert: { name: "Stone desert", color: [178, 152, 116] },
  lavaField: { name: "Lava field", color: [86, 74, 70] },
  canyon: { name: "Canyons", color: [184, 106, 66] },
  oasis: { name: "Oasis", color: [66, 140, 88] },
  wadi: { name: "Dry riverbed", color: [214, 200, 164] },
  cedar: { name: "Cedar forest", color: [66, 92, 70] },
  mountains: { name: "Mountains", color: [139, 112, 90] },
  peaks: { name: "Snowy peaks", color: [240, 238, 232] },
};
const TILE = 128;
const ZOOMS = { min: 1.5, max: 48 };
const ICONS_UNTIL = 14;
const FRAME_BUDGET_MS = 10;

const $ = <T extends HTMLElement>(id: string) => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
};
const canvas = $<HTMLCanvasElement>("map");
const context = canvas.getContext("2d");
if (!context) throw new Error("2D canvas is not available");
const g = context;

interface World {
  grown: Grown;
  roads: Map<string, Road[]>;
  tiles: Map<string, HTMLCanvasElement>;
  places: Map<string, Place[]>;
}
let world: World;
const view = { x: 0, z: 0, scale: 11 }; // Metres per pixel.
let dirty = true;

function drawTile(ground: Grown["surfaceAt"], level: number, tx: number, tz: number) {
  const tile = document.createElement("canvas");
  tile.width = TILE;
  tile.height = TILE;
  const c = tile.getContext("2d");
  if (!c) return tile;
  const image = c.createImageData(TILE, TILE);
  const above = new Float64Array(TILE);
  for (let i = 0; i < TILE; i++)
    above[i] = ground((tx * TILE + i) * level, (tz * TILE - 1) * level).height;
  for (let j = 0; j < TILE; j++) {
    const z = (tz * TILE + j) * level;
    let left = ground((tx * TILE - 1) * level, z).height;
    for (let i = 0; i < TILE; i++) {
      const { land, height } = ground((tx * TILE + i) * level, z);
      // Light from the north-west, flattened as you zoom out.
      const slope = (height - left + height - (above[i] ?? height)) / level;
      const wet = isWater(land);
      const light = wet ? 1 : 1 + Math.max(-0.4, Math.min(0.3, slope * 0.55));
      const [r, gr, b] = LANDS[land].color;
      const o = (j * TILE + i) * 4;
      image.data[o] = r * light;
      image.data[o + 1] = gr * light;
      image.data[o + 2] = b * light;
      image.data[o + 3] = 255;
      left = height;
      above[i] = height;
    }
  }
  c.putImageData(image, 0, 0);
  return tile;
}

function label(text: string, x: number, y: number, size: number) {
  g.font = `bold ${size}px Georgia, serif`;
  g.textAlign = "center";
  g.lineJoin = "round";
  g.lineWidth = 4;
  g.strokeStyle = "#f3e4c4";
  g.strokeText(text, x, y);
  g.fillStyle = "#2b2118";
  g.fillText(text, x, y);
}

function marker(x: number, y: number, radius: number, color: string, text = "") {
  g.beginPath();
  g.arc(x, y, radius, 0, 7);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "#2b2118";
  g.stroke();
  if (!text) return;
  g.font = `bold ${radius + 3}px Georgia, serif`;
  g.textAlign = "center";
  g.fillStyle = "#fff";
  g.fillText(text, x, y + radius * 0.4);
}

const toScreen = (p: { x: number; z: number }) => ({
  x: (p.x - view.x) / view.scale + innerWidth / 2,
  y: (p.z - view.z) / view.scale + innerHeight / 2,
});
const toWorld = (x: number, y: number) => ({
  x: (x - innerWidth / 2) * view.scale + view.x,
  z: (y - innerHeight / 2) * view.scale + view.z,
});

const PLACE_TILE = 2800;
function visiblePlaces(): Place[] {
  const a = toWorld(0, 0);
  const b = toWorld(innerWidth, innerHeight);
  const all: Place[] = [];
  for (let k = Math.floor(a.z / PLACE_TILE); k * PLACE_TILE <= b.z; k++)
    for (let i = Math.floor(a.x / PLACE_TILE); i * PLACE_TILE <= b.x; i++) {
      const key = `${i},${k}`;
      let found = world.places.get(key);
      if (!found) {
        const x = i * PLACE_TILE;
        const z = k * PLACE_TILE;
        found = world.grown.planner.placesIn(x, z, x + PLACE_TILE, z + PLACE_TILE);
        world.places.set(key, found);
      }
      all.push(...found);
    }
  return all;
}

function visibleRoads(): Road[] {
  const a = toWorld(0, 0);
  const b = toWorld(innerWidth, innerHeight);
  const all: Road[] = [];
  for (let k = Math.floor(a.z / PLACE_TILE) - 1; (k - 1) * PLACE_TILE <= b.z; k++)
    for (let i = Math.floor(a.x / PLACE_TILE) - 1; (i - 1) * PLACE_TILE <= b.x; i++) {
      const key = `${i},${k}`;
      let found = world.roads.get(key);
      if (!found) {
        const x = i * PLACE_TILE;
        const z = k * PLACE_TILE;
        found = world.grown.planner.roadsIn(x, z, x + PLACE_TILE, z + PLACE_TILE);
        world.roads.set(key, found);
      }
      all.push(...found);
    }
  return all;
}

function drawRoad({ points }: Road) {
  g.beginPath();
  for (const p of points) {
    const at = toScreen(p);
    g.lineTo(at.x, at.y);
  }
  g.lineWidth = Math.max(1.6, 5 / view.scale);
  g.strokeStyle = "#7a4f2f";
  g.setLineDash([7, 4]);
  g.stroke();
  g.setLineDash([]);
}

function render() {
  requestAnimationFrame(render);
  if (!dirty) return;
  dirty = false;
  const ratio = devicePixelRatio;
  const w = Math.round(innerWidth * ratio);
  const h = Math.round(innerHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.fillStyle = "#cfae78";
  g.fillRect(0, 0, innerWidth, innerHeight);

  const level = 2 ** Math.round(Math.log2(view.scale));
  const span = TILE * level;
  const size = span / view.scale;
  const a = toWorld(0, 0);
  const b = toWorld(innerWidth, innerHeight);
  const started = performance.now();
  for (let tz = Math.floor(a.z / span); tz * span <= b.z; tz++)
    for (let tx = Math.floor(a.x / span); tx * span <= b.x; tx++) {
      const key = `${level}:${tx},${tz}`;
      let tile = world.tiles.get(key);
      if (!tile) {
        if (performance.now() - started > FRAME_BUDGET_MS) {
          dirty = true; // Finish on later frames, so dragging stays smooth.
          continue;
        }
        tile = drawTile(world.grown.surfaceAt, level, tx, tz);
        world.tiles.set(key, tile);
        if (world.tiles.size > 600) world.tiles.delete(world.tiles.keys().next().value ?? "");
      }
      const at = toScreen({ x: tx * span, z: tz * span });
      g.drawImage(tile, at.x, at.y, size + 0.6, size + 0.6);
    }

  if (view.scale < ICONS_UNTIL) {
    for (const road of visibleRoads()) drawRoad(road);
    for (const p of visiblePlaces()) {
      const at = toScreen(p);
      marker(at.x, at.y, 5, p.isSettled ? "#e0a13c" : "#f3e4c4");
      if (view.scale < 5) label(p.name, at.x, at.y + 20, 14);
    }
  }
  for (const p of world.grown.planner.specials) {
    const at = toScreen(p);
    if (p.kind === "wonder") marker(at.x, at.y, 11, "#6b4a86", "✦");
    else marker(at.x, at.y, 13, "#9c3f28", String(p.number));
    label(p.name, at.x, at.y + 31, 17);
  }
  const home = toScreen({ x: 0, z: 0 });
  marker(home.x, home.y, 13, "#1f6f78", "★");
  label("Your first camp", home.x, home.y + 31, 17);
}

const minutesAway = (p: { x: number; z: number }) =>
  Math.max(1, Math.round(Math.hypot(p.x, p.z) / RUN_SPEED / 60));

function grow(name: string) {
  const grown = createWorld(seedFromText(name));
  world = { grown, roads: new Map(), tiles: new Map(), places: new Map() };
  $<HTMLInputElement>("seed").value = name;
  history.replaceState(null, "", `?world=${encodeURIComponent(name)}`);
  Object.assign(view, { x: 0, z: 0 });
  const list = (kind: "seal" | "wonder") =>
    grown.planner.specials
      .filter((p) => p.kind === kind)
      .map((p) => {
        const row = document.createElement("button");
        row.type = "button";
        const hint = document.createElement("small");
        hint.textContent = `${p.hint}, ${minutesAway(p)} min run`;
        row.append(kind === "seal" ? `${p.number}. ${p.name}` : p.name, hint);
        row.addEventListener("click", () => {
          Object.assign(view, { x: p.x, z: p.z, scale: 4 });
          dirty = true;
        });
        const item = document.createElement("li");
        item.append(row);
        return item;
      });
  $("seals").replaceChildren(...list("seal"));
  $("wonders").replaceChildren(...list("wonder"));
  dirty = true;
}

for (const { name, color } of Object.values(LANDS)) {
  const row = document.createElement("div");
  const swatch = document.createElement("i");
  swatch.style.background = `rgb(${color.join(" ")})`;
  row.append(swatch, name);
  $("legend").append(row);
}
$("seedForm").addEventListener("submit", (e) => {
  e.preventDefault();
  grow($<HTMLInputElement>("seed").value.trim() || "Baghdad");
});
$("random").addEventListener("click", () => grow(`World ${Math.floor(Math.random() * 1e6)}`));

canvas.addEventListener("pointerdown", (e) => canvas.setPointerCapture(e.pointerId));
canvas.addEventListener("pointermove", (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) {
    view.x -= e.movementX * view.scale;
    view.z -= e.movementY * view.scale;
    dirty = true;
  }
  const at = toWorld(e.clientX, e.clientY);
  const near = world.grown.planner.specials.find(
    (p) => Math.hypot(p.x - at.x, p.z - at.z) < 16 * view.scale,
  );
  const find =
    view.scale < ICONS_UNTIL
      ? visiblePlaces().find((p) => Math.hypot(p.x - at.x, p.z - at.z) < 9 * view.scale)
      : undefined;
  const what = near?.name ?? find?.name ?? LANDS[world.grown.surfaceAt(at.x, at.z).land].name;
  $("where").textContent = `${what}, ${minutesAway(at)} min run from camp`;
});
canvas.addEventListener("dblclick", (e) => {
  const at = toWorld(e.clientX, e.clientY);
  const name = encodeURIComponent($<HTMLInputElement>("seed").value);
  const spot = `${at.x.toFixed(0)},${at.z.toFixed(0)},0`;
  window.open(`/world.html?world=${name}&at=${spot}`, "shayville-world");
});
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const before = toWorld(e.clientX, e.clientY);
    const wanted = view.scale * Math.exp(e.deltaY * 0.0012);
    view.scale = Math.min(ZOOMS.max, Math.max(ZOOMS.min, wanted));
    const after = toWorld(e.clientX, e.clientY);
    view.x += before.x - after.x;
    view.z += before.z - after.z;
    dirty = true;
  },
  { passive: false },
);
addEventListener("resize", () => {
  dirty = true;
});

grow(new URLSearchParams(location.search).get("world") || "Baghdad");
render();
