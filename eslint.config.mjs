// ESLint flat configuration for the whole repository (ADR 0010, ENG-01 to ENG-05).
// Style is not linted here: Prettier is the only formatter (ENG-02).
import eslint from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/",
      "**/dist/",
      "**/coverage/",
      "**/test-results/",
      "**/playwright-report/",
    ],
  },

  // Report disable comments that no longer suppress anything (ENG-05 keeps them honest).
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
  },

  // Plain JavaScript config files at the repository root.
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [eslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
  },

  // All TypeScript, type-aware (ENG-01). `any` is an error; a justified use needs an
  // eslint-disable comment that names the rule and gives the reason (ENG-03, ENG-05).
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },

  // Client only: React hooks rules and accessibility rules for markup (ENG-01).
  {
    files: ["client/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    languageOptions: {
      globals: globals.browser,
    },
  },

  // Client room store: only lib/socket.ts writes it (ADR 0008, build spec 8.6).
  {
    files: ["client/src/**/*.{ts,tsx}"],
    // Tests reset and seed the store directly; the rule guards production code only.
    ignores: ["client/src/lib/socket.ts", "client/src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/state/roomStore"],
              importNames: ["setRoomView", "clearRoom"],
              message: "Only lib/socket.ts writes the room store (ADR 0008).",
            },
          ],
        },
      ],
    },
  },

  // Banned globals in the deterministic modules (ENG-48, ADR 0007). Time and randomness reach these
  // modules through injected dependencies. Only server/src/index.ts and server/src/config.ts may use them.
  // `bun run check:deps` runs this rule on the same paths.
  {
    files: [
      "server/src/game/**/*.ts",
      "server/src/room/roomService.ts",
      "server/src/room/timers.ts",
    ],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Inject the clock (ENG-48)." },
        { object: "Math", property: "random", message: "Inject randomness (ENG-48)." },
        {
          object: "process",
          property: "env",
          message: "Read config in server/src/config.ts (ENG-48).",
        },
      ],
      "no-restricted-globals": [
        "error",
        {
          name: "setTimeout",
          message: "Timers are injected or live in server/src/index.ts (ENG-48).",
        },
        {
          name: "setInterval",
          message: "Timers are injected or live in server/src/index.ts (ENG-48).",
        },
      ],
    },
  },

  // Node-based packages (server, e2e) run on Node/Bun globals.
  {
    files: ["server/**/*.ts", "e2e/**/*.ts"],
    languageOptions: {
      globals: globals.node,
    },
  },
);
