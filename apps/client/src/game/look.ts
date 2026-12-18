/**
 * Turning raw mouse reports into looking around. Browsers have two quirks to hide: the
 * cursor stops at the edge of the screen until it is captured, and a captured one is
 * quietly moved back to the middle, which can be reported as a great leap backwards.
 */
export function createMouseFilter() {
  let last = 0;
  /** Sideways movement to act on, given the width of the window. */
  return (dx: number, width: number): number => {
    const isLeap = Math.abs(dx) > width * 0.2 && dx * last <= 0;
    if (isLeap) return 0;
    last = dx || last;
    return Math.min(400, Math.max(-400, dx));
  };
}

const EDGE = 3;
/** -1 or 1 while a free cursor rests against the left or right edge, otherwise 0. */
export const edgePush = (x: number, width: number): -1 | 0 | 1 =>
  x <= EDGE ? -1 : x >= width - 1 - EDGE ? 1 : 0;
