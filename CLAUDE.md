# Shayville: notes for AI assistants

Browser multiplayer life sim in Abbasid Baghdad. Read `docs/vision.md` first; it
defines scope. Stay within the current vertical slice unless asked otherwise.

## Stack

- pnpm workspaces. Client in `apps/client` (Vite + Three.js + TypeScript, strict).
  Server and shared packages will go in `packages/`.
- Biome for lint and format (no ESLint or Prettier). Vitest for unit tests,
  Playwright for E2E.

## Before finishing a change

Run `pnpm verify`. If you touched anything that affects rendering or boot, also
run `pnpm test:e2e`.

## Conventions

- Keep game logic in pure, testable functions (see `src/game/input.ts` and
  `src/game/loop.ts`). Keep Three.js and DOM wiring thin.
- The simulation runs on a fixed timestep (`createFixedStepper`). Don't put
  gameplay logic in the per-frame render callback; server reconciliation will
  depend on this.
- Performance matters from day one: share geometries and materials, and prefer
  `InstancedMesh` for repeated objects.
- Historical setting: check that items, games and customs fit ~800 AD Baghdad
  before adding them.
