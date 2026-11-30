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

The full run commands (`bun run dev` for development and `bun start` for a single process) are planned and will be listed here when the scripts are added to `package.json`. See [`docs/02-build-spec-for-ai-agent.md`](docs/02-build-spec-for-ai-agent.md), section 11.

## Test and check

```sh
bun run format:check   # fails if any file is not formatted
bun run lint           # ESLint, warnings are errors
bun run typecheck      # TypeScript in every package
bun run check:deps     # module boundary and cycle rules
bun run check:scripts-docs  # every root script is named in this file or CONTRIBUTING.md
```

The unit, component and end-to-end test commands are planned (see [`CONTRIBUTING.md`](CONTRIBUTING.md#scripts)).

## Deploy

Deployment is one process. The planned steps, from [`docs/02-build-spec-for-ai-agent.md`](docs/02-build-spec-for-ai-agent.md) section 11, are:

1. `bun run build`: builds the client to `client/dist` and the server to `server/dist`.
2. `bun start`: the Bun server serves `client/dist` and the Socket.IO endpoint on one port.

Neither script exists in `package.json` yet, so these steps cannot run today.

## Documentation

- [`CONTRIBUTING.md`](CONTRIBUTING.md): setup, workflow, scripts, CI and ADRs.
- [`docs/01-requirements.md`](docs/01-requirements.md): requirements.
- [`docs/02-build-spec-for-ai-agent.md`](docs/02-build-spec-for-ai-agent.md): build specification.
- [`docs/03-module-architecture.md`](docs/03-module-architecture.md): module architecture.
- [`docs/04-engineering-standards.md`](docs/04-engineering-standards.md): quality rules (ENG-xx), including the full target script list in section 9.
- [`docs/adr/`](docs/adr/): architecture decision records.
