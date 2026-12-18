/**
 * Drops render resolution when frames run long. It only goes down: with vsync on we
 * can't measure spare headroom, and bouncing between resolutions looks worse than
 * staying slightly soft.
 */
const SCALES = [1, 0.85, 0.7, 0.6] as const;
const WINDOW = 60;
const SLOW_MS = 21;
/** Share of frames allowed to miss a screen refresh before it counts as judder. */
const MISSED = 0.1;

export function createQualityGovernor() {
  let level = 0;
  let times: number[] = [];
  let wasSlow = false;
  return {
    get scale(): number {
      return SCALES[level] ?? 0.6;
    },
    /** Feed a frame time; returns true when `scale` has just changed. */
    sample(ms: number): boolean {
      if (ms > 250) return false; // Tab switch or load hitch, not a rendering cost.
      times.push(ms);
      if (times.length < WINDOW) return false;
      const sorted = times.sort((a, b) => a - b);
      const average = sorted.reduce((sum, t) => sum + t, 0) / WINDOW;
      // Work slightly over one refresh shows up as mostly normal frames and some double ones.
      const usual = sorted[WINDOW / 2] ?? 0;
      const missed = sorted.filter((t) => t > usual * 1.5).length / WINDOW;
      times = [];
      const isSlow = average > SLOW_MS || missed > MISSED;
      // One slow spell may be some other program; two in a row is us.
      const isSustained = isSlow && wasSlow;
      wasSlow = isSlow && !isSustained;
      if (!isSustained || level >= SCALES.length - 1) return false;
      level++;
      return true;
    },
  };
}
