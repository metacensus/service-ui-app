import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { defineConfig, globalIgnores } from "eslint/config";
import { importX } from "eslint-plugin-import-x";
import jsxA11y from "eslint-plugin-jsx-a11y";
import tseslint from "typescript-eslint";

// A factory's key is [entity, ...params].
const viaFactory = "Read the key from its queryOptions factory in the feature's queries.ts or keys.ts.";
const wrapper = "TSAsExpression, TSSatisfiesExpression, TSTypeAssertion";
const literalKey = `:matches(ArrayExpression, :matches(${wrapper})[expression.type='ArrayExpression'], :matches(${wrapper})[expression.expression.type='ArrayExpression'])`;

export default defineConfig(
  globalIgnores(["dist", "public"]),
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [jsxA11y.flatConfigs.recommended],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-alert": "error",
      "no-console": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/queries.ts", "src/**/keys.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: `Property:matches([key.name='queryKey'], [key.value='queryKey']) > ${literalKey}.value`,
          message: viaFactory,
        },
        {
          selector: `CallExpression[callee.property.name=/^(get|set)Quer(y|ies)Data$/] > ${literalKey}.arguments:first-child`,
          message: viaFactory,
        },
      ],
    },
  },

  // Without `import-x/extensions`, the rule skips TypeScript files.
  {
    name: "no-import-cycle",
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "import-x": importX },
    settings: {
      "import-x/extensions": [".ts", ".tsx"],
      "import-x/resolver-next": [createTypeScriptImportResolver({ project: "./tsconfig.json" })],
    },
    rules: { "import-x/no-cycle": "error" },
  },

  // A scrollable region takes a tab stop so the keyboard can scroll it, as `region` with a name.
  {
    name: "scrollable-region",
    files: ["src/features/workbench/model-steps/ModelSteps.tsx"],
    rules: { "jsx-a11y/no-noninteractive-tabindex": ["error", { roles: ["tabpanel", "region"] }] },
  },

  // Routing and links come from @tanstack/react-router.
  {
    name: "no-framework-shims",
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "**/*-compat", "**/shared/Link"],
              message: "Import routing and links from @tanstack/react-router, as router.tsx does.",
            },
          ],
        },
      ],
    },
  },

  // The one place a failure reaches the console.
  {
    name: "failure-report",
    files: ["src/lib/failure.ts"],
    rules: { "no-console": "off" },
  },
);
