# ADR 0010: Linting, formatting and strict typing

- **Status:** Proposed
- **Date:** 2026-11-27
- **Deciders:** Build team, for review by the product owner
- **Source:** `04-engineering-standards.md` section 3 (ENG-01 to ENG-07)

## Context

The codebase has three packages written in one language and checked by one team. Without shared rules, style and type discipline drift, and review time goes on formatting. The standards require lint, format and type checks in CI, with warnings treated as errors.

## Decision

- **Linter:** ESLint with the flat configuration, `typescript-eslint` with type-aware rules, `eslint-plugin-react-hooks` for the client, and `eslint-plugin-jsx-a11y` for the client's markup.
- **Formatter:** Prettier, configured at the repository root. It is the only formatter. ESLint does not enforce style rules that Prettier already covers.
- **Types:** TypeScript with `strict: true` and `noUncheckedIndexedAccess: true` in every package. `any` is forbidden by an ESLint rule, except on a line with a comment that gives the reason.
- **Warnings are errors** in the lint script, and `eslint-disable` comments must name the rule and give a reason (ENG-05).
- **Editor settings** come from `.editorconfig`, so line endings and indentation match Prettier (ENG-07).
- **Scripts:** `format`, `format:check`, `lint`, `typecheck`, all listed in the standards (section 9) and run by `check`.

## Consequences

- Style is decided by a tool, so review concentrates on design.
- Strict typing catches the protocol and state mistakes that the wire contract is meant to prevent.
- **Negative:** strict settings slow down quick experiments. Accepted.
- **TypeScript version:** the workspace pins TypeScript 6.0 (`~6.0.3`). typescript-eslint 8.x refuses TypeScript 7 (its peer range is `<6.1.0`), so type-aware linting needs the 6.0 line. Revisit when typescript-eslint supports TypeScript 7.
- **Negative:** the type-aware lint step is slower than a plain lint. The build agent should keep it in the same `check` script to avoid a second, slower path.

## Alternatives considered

- **Biome for lint and format:** faster and simpler to set up, but it does not replace the boundary checks, which are needed anyway (ADR 0009). Chosen tool set kept to one linter and one formatter.
- **ESLint with its own formatting rules and no Prettier:** more rules to maintain, and a worse experience for contributors.
- **TypeScript without `strict`:** leaves null and undefined mistakes that the room state would make likely.
