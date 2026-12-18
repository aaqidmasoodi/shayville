import type { Answer, Job, Request } from "./worker";

/** Hands jobs to the workers, most urgent first. */
export function createGrower(seed: number) {
  // Leave cores for drawing and for the rest of the computer.
  const count = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
  const queue: { job: Job; urgency: number; done: (r: Answer["result"]) => void }[] = [];
  const pending = new Map<number, (r: Answer["result"]) => void>();
  const idle: Worker[] = [];
  const arrived: (() => void)[] = [];
  let nextId = 0;

  function feed() {
    while (idle.length && queue.length) {
      let best = 0;
      for (let i = 1; i < queue.length; i++)
        if ((queue[i]?.urgency ?? 0) < (queue[best]?.urgency ?? 0)) best = i;
      const [next] = queue.splice(best, 1);
      const worker = idle.pop();
      if (!next || !worker) return;
      const id = nextId++;
      pending.set(id, next.done);
      worker.postMessage({ id, seed, job: next.job } satisfies Request);
    }
  }
  for (let i = 0; i < count; i++) {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<Answer>) => {
      const done = pending.get(data.id);
      pending.delete(data.id);
      idle.push(worker);
      feed();
      if (done) arrived.push(() => done(data.result));
    });
    worker.addEventListener("error", (e) => console.error("World worker failed:", e.message));
    idle.push(worker);
  }
  return {
    /** Lower urgency numbers come first. */
    grow<T extends Answer["result"]>(job: Job, urgency: number, done: (r: T) => void) {
      queue.push({ job, urgency, done: (r) => done(r as T) });
      feed();
    },
    /** Put finished pieces into the world, for at most this long, so no frame runs over. */
    deliver(milliseconds: number) {
      const end = performance.now() + milliseconds;
      do arrived.shift()?.();
      while (arrived.length && performance.now() < end);
    },
    get isBusy() {
      return pending.size + queue.length + arrived.length > 0;
    },
  };
}
export type Grower = ReturnType<typeof createGrower>;
