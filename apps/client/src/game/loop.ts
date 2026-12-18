/**
 * Fixed-timestep accumulator. Simulation advances in constant steps
 * (deterministic, network-friendly); rendering happens once per frame.
 */
export interface FixedStepper {
  /** Feed real elapsed seconds; returns how many fixed steps to simulate. */
  advance(elapsedSeconds: number): number;
  /** Fraction (0..1) between the last and next step, for render interpolation. */
  readonly alpha: number;
}

export function createFixedStepper(stepSeconds = 1 / 60, maxStepsPerFrame = 5): FixedStepper {
  let accumulator = 0;
  return {
    advance(elapsedSeconds) {
      accumulator += Math.max(0, elapsedSeconds);
      // Epsilon absorbs float drift (0.25 - 0.2 + 0.05 is just under 0.1).
      let steps = Math.floor(accumulator / stepSeconds + 1e-9);
      if (steps > maxStepsPerFrame) {
        // Spiral-of-death guard: drop the backlog after a long stall (e.g. tab switch).
        steps = maxStepsPerFrame;
        accumulator = 0;
        return steps;
      }
      accumulator = Math.max(0, accumulator - steps * stepSeconds);
      return steps;
    },
    get alpha() {
      return accumulator / stepSeconds;
    },
  };
}
