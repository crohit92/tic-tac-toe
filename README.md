# Tic-Tac-Toe Online

A two-player online tic-tac-toe game. Players create or join a room with a code, take turns, and play in real time. The server keeps all game state in memory, so the app needs no database, Redis or Docker.

The design is in [`docs/`](docs/). Start with [`docs/02-build-spec-for-ai-agent.md`](docs/02-build-spec-for-ai-agent.md) for the build specification and [`docs/adr/`](docs/adr/) for the architecture decisions.

To contribute, read [`CONTRIBUTING.md`](CONTRIBUTING.md): it covers setup, the branch and pull request flow, every root script, CI, and how to add an ADR.

## Requirements

- [Bun](https://bun.sh) 1.4.5 (the version pinned in `package.json`).

## Run

```sh
bun install
```

`bun install` installs all workspaces (`shared`, `server`, `client`, `e2e`) at once.

To run the app as one process, build it and start it:

```sh
bun run build   # client to client/dist, server to server/dist
bun start       # serves the app and Socket.IO on one port (PORT, default 3000)
```

Then open http://localhost:3000. The development server (`bun run dev`) is planned; see [`docs/02-build-spec-for-ai-agent.md`](docs/02-build-spec-for-ai-agent.md), section 11.

## Test and check

```sh
bun run format:check   # fails if any file is not formatted
bun run lint           # ESLint, warnings are errors
bun run typecheck      # TypeScript in every package
bun run check:deps     # module boundary and cycle rules
bun run check:scripts-docs  # every root script is named in this file or CONTRIBUTING.md
```

End-to-end tests run the built app in two browser contexts (one per player):

```sh
bunx playwright install chromium   # once per machine
bun run test:e2e                   # builds, then runs the Playwright suite in e2e/
```

Before each release, run the same suite on Firefox and WebKit as well (ENG-33). This needs `bunx playwright install firefox webkit` once per machine:

```sh
bun run test:e2e:cross-browser     # Chromium, Firefox and WebKit
```

Unit, integration and component tests run with the coverage gate, which fails below 80%. For `shared` and `server` it covers lines, functions and statements (Bun cannot measure branches); for `client` it covers all four:

```sh
bun run test:coverage   # shared and server (bun test), then client (Vitest); reports go to coverage/
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md#scripts) for what each script does.

## Deploy

Deployment is one process, with no database, Redis or Docker (build spec section 11):

1. `bun run build`: builds the client to `client/dist` and the server to `server/dist`.
2. `bun start`: the Bun server serves `client/dist` and the Socket.IO endpoint on one port. It stops at startup if the client has not been built.

## Documentation

- [`CONTRIBUTING.md`](CONTRIBUTING.md): setup, workflow, scripts, CI and ADRs.
- [`docs/01-requirements.md`](docs/01-requirements.md): requirements.
- [`docs/02-build-spec-for-ai-agent.md`](docs/02-build-spec-for-ai-agent.md): build specification.
- [`docs/03-module-architecture.md`](docs/03-module-architecture.md): module architecture.
- [`docs/04-engineering-standards.md`](docs/04-engineering-standards.md): quality rules (ENG-xx), including the full target script list in section 9.
- [`docs/adr/`](docs/adr/): architecture decision records.
