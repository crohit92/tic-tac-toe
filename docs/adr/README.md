# Architecture Decision Records

These records explain the architecture of Tic-Tac-Toe Online. They are derived from the requirements (`../01-requirements.md`), the build specification (`../02-build-spec-for-ai-agent.md`), the module architecture (`../03-module-architecture.md`) and the engineering standards (`../04-engineering-standards.md`).

## How to add a record

1. Copy the format of an existing record.
2. Number it with the next free four-digit number.
3. Status: `Proposed` until agreed, then `Accepted`. A replaced record is marked `Superseded by ADR-XXXX` and kept.

## Index

| ADR                                                                   | Title                                                                | Status   |
| --------------------------------------------------------------------- | -------------------------------------------------------------------- | -------- |
| [0001](0001-stakeholder-stack-and-runtime.md)                         | Stakeholder stack and runtime constraints                            | Accepted |
| [0002](0002-repository-layout-and-workspaces.md)                      | Repository layout: library, applications and test suite              | Proposed |
| [0003](0003-single-process-synchronous-room-commands.md)              | Single server process with synchronous room commands                 | Proposed |
| [0004](0004-server-authoritative-state-and-pure-rules.md)             | Server-authoritative state and pure game rules                       | Proposed |
| [0005](0005-realtime-protocol-commands-and-views.md)                  | Realtime protocol: commands with acknowledgements, per-viewer views  | Proposed |
| [0006](0006-room-lifecycle-and-inactivity-clock.md)                   | Room lifecycle and a single inactivity clock                         | Proposed |
| [0007](0007-injected-clock-randomness-and-persistence.md)             | Injected clock, randomness and room storage                          | Proposed |
| [0008](0008-client-feature-structure-and-single-realtime-boundary.md) | Client structure with one realtime boundary                          | Proposed |
| [0009](0009-module-boundaries-enforced-by-tooling.md)                 | Module boundaries enforced by tooling                                | Proposed |
| [0010](0010-linting-formatting-and-strict-typing.md)                  | Linting, formatting and strict typing                                | Proposed |
| [0011](0011-test-strategy-and-coverage-gate.md)                       | Test strategy, Playwright end-to-end tests and the 80% coverage gate | Proposed |
| [0012](0012-ci-quality-gates-and-validation-scripts.md)               | CI quality gates and repository validation scripts                   | Proposed |

Only ADR 0001 is Accepted, because it records the stakeholder's choices. The others are to be reviewed before the build team treats them as fixed.
