// Module boundary rules for the repository (ADR 0009, ENG-40 to ENG-48 and ENG-45).
// Run with `bun run check:deps`. The allowed-dependency table is 03-module-architecture.md section 3:
// each `allowed` rule below is one row of that table. A dependency that matches no row is rejected,
// so a blank cell in the table is a forbidden import.
// Banned globals (ENG-48) are not visible to dependency-cruiser; ESLint enforces them (see eslint.config.mjs).

// Paths are relative to the repository root.
const SHARED = "^shared/";
const CLIENT = "^client/";
const SERVER = "^server/";

// Server modules, as named in 03-module-architecture.md section 3.
const SRV = {
  index: "^server/src/index\\.ts$",
  config: "^server/src/config\\.ts$",
  util: "^server/src/util/",
  game: "^server/src/game/",
  roomStore: "^server/src/room/roomStore\\.ts$",
  roomService: "^server/src/room/roomService\\.ts$",
  timers: "^server/src/room/timers\\.ts$",
  sweep: "^server/src/room/sweep\\.ts$",
  handlers: "^server/src/socket/handlers\\.ts$",
  rateLimit: "^server/src/socket/rateLimit\\.ts$",
  // Not in the section 3 table: the Socket.IO bootstrap module. It is treated as transport.
  realtime: "^server/src/realtime\\.ts$",
};

// Third-party packages a transport module may use (the "Socket.IO / Bun APIs" column).
const TRANSPORT_NPM = "^node_modules/(\\.bun/)?(socket\\.io|@socket\\.io(\\+|/)bun-engine)[@/]";
const NPM = ["npm", "npm-dev", "npm-optional", "npm-peer", "npm-bundled"];

const toPath = (...patterns) => ({ path: `(${patterns.join("|")})` });

module.exports = {
  // A dependency that no allowed row covers is a blank cell in the table: an error, not a warning.
  allowedSeverity: "error",
  forbidden: [
    {
      name: "shared-does-not-reach-applications",
      severity: "error",
      comment: "ENG-40: shared/ must not import server/ or client/, directly or indirectly.",
      from: { path: SHARED },
      to: { reachable: true, path: `(${SERVER}|${CLIENT})` },
    },
    {
      name: "client-not-server",
      severity: "error",
      comment: "ENG-42: client/ imports shared/ only, not server/.",
      from: { path: CLIENT },
      to: { path: SERVER },
    },
    {
      name: "server-not-client",
      severity: "error",
      comment: "ENG-43: server/ imports shared/ only, not client/.",
      from: { path: SERVER },
      to: { path: CLIENT },
    },
    {
      name: "no-circular-dependencies",
      severity: "error",
      comment: "ENG-45: no circular dependencies, checked across the whole repository.",
      from: {},
      to: { circular: true },
    },
    {
      name: "socket-handlers-not-room-store",
      severity: "error",
      comment: "ENG-46: socket handlers go through roomService, never roomStore.",
      from: { path: SRV.handlers },
      to: { path: SRV.roomStore },
    },
    {
      name: "only-socket-module-imports-socket-io-client",
      severity: "error",
      comment:
        "ADR 0008: lib/socket.ts is the only client module that imports socket.io-client. Pages and components use its exports.",
      from: { path: CLIENT, pathNot: "^client/src/lib/socket\\.ts$" },
      to: { path: "^node_modules/(\\.bun/)?socket\\.io-client[@/]", dependencyTypes: NPM },
    },
    {
      name: "components-not-socket-or-state",
      severity: "error",
      comment:
        "ENG-47: components receive props; they do not import lib/socket.ts or state/roomStore.ts.",
      from: { path: "^client/src/components/" },
      to: { path: "^client/src/(lib/socket|state/roomStore)\\.ts$" },
    },
  ],

  allowed: [
    // Row: index.ts (composition root)
    {
      comment: "allowed: index",
      from: { path: SRV.index },
      to: toPath(
        SHARED,
        SRV.util,
        SRV.config,
        SRV.roomStore,
        SRV.roomService,
        SRV.sweep,
        SRV.handlers,
        SRV.rateLimit,
        SRV.realtime,
      ),
    },
    {
      comment: "allowed: index-transport",
      from: { path: SRV.index },
      to: { path: TRANSPORT_NPM, dependencyTypes: NPM },
    },

    // Row: socket/handlers
    {
      comment: "allowed: handlers",
      from: { path: SRV.handlers },
      to: toPath(SHARED, SRV.util, SRV.config, SRV.roomService, SRV.rateLimit),
    },
    {
      comment: "allowed: handlers-transport",
      from: { path: SRV.handlers },
      to: { path: TRANSPORT_NPM, dependencyTypes: NPM },
    },

    // Row: socket/rateLimit
    { comment: "allowed: rate-limit", from: { path: SRV.rateLimit }, to: toPath(SHARED) },

    // Not in the table: realtime.ts, transport only.
    {
      comment: "allowed: realtime-transport",
      from: { path: SRV.realtime },
      to: { path: TRANSPORT_NPM, dependencyTypes: NPM },
    },

    // Row: room/sweep
    {
      comment: "allowed: sweep",
      from: { path: SRV.sweep },
      to: toPath(SHARED, SRV.config, SRV.roomStore, SRV.roomService),
    },

    // Row: room/roomService
    {
      comment: "allowed: room-service",
      from: { path: SRV.roomService },
      to: toPath(SHARED, SRV.util, SRV.config, SRV.game, SRV.timers, SRV.roomStore),
    },

    // Row: room/roomStore
    { comment: "allowed: room-store", from: { path: SRV.roomStore }, to: toPath(SHARED) },

    // Row: room/timers
    { comment: "allowed: timers", from: { path: SRV.timers }, to: toPath(SHARED) },

    // Row: game/rules
    { comment: "allowed: game", from: { path: SRV.game }, to: toPath(SHARED) },

    // Row: util/*
    { comment: "allowed: util", from: { path: SRV.util }, to: toPath(SHARED) },

    // Row: config.ts (no internal imports)

    // Row: shared/* (ADR 0009 allows third-party npm packages such as zod)
    { comment: "allowed: shared", from: { path: SHARED }, to: { path: SHARED } },
    { comment: "allowed: shared-npm", from: { path: SHARED }, to: { dependencyTypes: NPM } },

    // Row: client/* (shared only, plus client-internal and third-party packages)
    { comment: "allowed: client", from: { path: CLIENT }, to: toPath(SHARED, CLIENT) },
    { comment: "allowed: client-npm", from: { path: CLIENT }, to: { dependencyTypes: NPM } },
  ],

  options: {
    // Packages are not followed; only their edges from our code matter.
    doNotFollow: { path: "node_modules" },
    // ENG-45: `import type` edges count too. A cycle made only of type imports still couples modules.
    tsPreCompilationDeps: true,
    // Tests and e2e are not part of the module table (ENG-10 to ENG-12 cover them separately).
    // Build output (client/dist, server/dist) is generated code, not source, so it is not scanned.
    exclude: { path: "(\\.test\\.tsx?$|^server/test/|^e2e/|^docs/|^(client|server)/dist/)" },
  },
};
