import { createWorld, type World } from "../worldgen/world";
import { type GroundTile, type Grove, groundTile, grove, type Tufts, tufts } from "./tiles";

/** Grows pieces of the world off the main thread, so walking never waits for them. */
export type Job =
  | { kind: "ground"; level: number; x: number; z: number }
  | { kind: "grove"; x: number; z: number }
  | { kind: "tufts"; x: number; z: number };
export type Request = { id: number; seed: number; job: Job };
export type Answer = { id: number; result: GroundTile | Grove | Tufts };

let world: World | undefined;

self.addEventListener("message", ({ data }: MessageEvent<Request>) => {
  if (world?.seed !== data.seed) world = createWorld(data.seed);
  const { job } = data;
  const buffers: Transferable[] = [];
  let result: Answer["result"];
  if (job.kind === "ground") {
    const tile = groundTile(world, job.level, job.x, job.z);
    for (const v of [...Object.values(tile), ...Object.values(tile.water ?? {})])
      if (ArrayBuffer.isView(v)) buffers.push(v.buffer);
    result = tile;
  } else if (job.kind === "grove") {
    result = grove(world, job.x, job.z);
  } else {
    const made = tufts(world, job.x, job.z);
    for (const v of Object.values(made.plants)) buffers.push(v.buffer);
    result = made;
  }
  self.postMessage({ id: data.id, result } satisfies Answer, { transfer: buffers });
});
