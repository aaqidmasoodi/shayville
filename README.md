# Shayville

A browser-based multiplayer life sim set in Abbasid Baghdad, around 800 AD.
You arrive with nothing and build a life in the city: trading, crafting, playing
shatranj and nard with strangers, and getting noticed by Shay, the Lady of the Bazaar.

> Early prototype. There's a courtyard to walk around in (`/`), generated worlds to walk
> and fly through (`/world.html`), and a map of them (`/map.html`).
> See [docs/vision.md](docs/vision.md) for where it's heading.

## Getting started

Requires Node 22+ and [pnpm](https://pnpm.io) (`corepack enable` will provide the pinned version).

```sh
pnpm install
pnpm dev          # http://localhost:5173 (WASD / arrow keys to move)
```

## Scripts

| Command                         | What it does                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                      | Start the client dev server                                                                                      |
| `pnpm build`                    | Production build                                                                                                 |
| `pnpm check` / `pnpm check:fix` | Lint + format check with Biome (fix with `:fix`)                                                                 |
| `pnpm typecheck`                | TypeScript across all packages                                                                                   |
| `pnpm test`                     | Unit tests (Vitest)                                                                                              |
| `pnpm test:e2e`                 | Browser smoke tests (Playwright). First time: `pnpm --filter @shayville/client exec playwright install chromium` |
| `pnpm verify`                   | Everything CI runs, except E2E                                                                                   |

Git hooks (Husky) format staged files on commit and run typecheck + unit tests on push.

## Layout

```
apps/client      Three.js + Vite browser client
packages/        shared code (server, shared types) will live here
docs/            design notes
```

## License

Code is [MIT](LICENSE). Third-party art is CC0; sources are listed in [`apps/client/art/README.md`](apps/client/art/README.md).
