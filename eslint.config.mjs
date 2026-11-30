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

  // Node-based packages (server, e2e) run on Node/Bun globals.
  {
    files: ["server/**/*.ts", "e2e/**/*.ts"],
    languageOptions: {
      globals: globals.node,
    },
  },
);
