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

  // A module never reaches itself back through its imports; a feature's barrel is where a cycle between features closes.
  {
    name: "no-import-cycle",
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "import-x": importX },
    settings: {
      "import-x/extensions": [".ts", ".tsx"],
      "import-x/parsers": { "@typescript-eslint/parser": [".ts", ".tsx"] },
      "import-x/resolver-next": [createTypeScriptImportResolver({ project: "./tsconfig.json" })],
    },
    rules: { "import-x/no-cycle": "error" },
  },

  // A scrollable region takes a tab stop so the keyboard can scroll it, as `region` with a name.
  {
    name: "scrollable-region",
    files: ["src/features/workbench/model-steps/ModelSteps.tsx"],
    rules: { "jsx-a11y/no-noninteractive-tabindex": ["error", { roles: ["tabpanel", "region"], tags: [] }] },
  },

  // The ratchet: each pending-* block lists the files that fail its rules today, and the change that fixes them deletes the block.
  {
    name: "pending-query-keys",
    files: [
      "src/app/(authenticated)/account/Keys.tsx",
      "src/app/(authenticated)/account/page.test.tsx",
      "src/app/(authenticated)/topics/[[]topicId]/topic-review/results/[[]paperId]/page.tsx",
      "src/components/partials/TopicLayout.test.tsx",
      "src/components/shared/SignedWrite.test.tsx",
      "src/components/shared/SignedWrite.tsx",
      "src/features/analysis/components/Analysis.test.tsx",
      "src/features/analysis/components/GuidelineFacts.test.tsx",
      "src/features/analysis/components/Review.test.tsx",
      "src/features/analysis/data/review.ts",
      "src/features/analysis/hooks/useEvidenceQuestions.ts",
      "src/features/analysis/hooks/useGuidelines.ts",
      "src/features/consensus-statements/consensusStatements.test.tsx",
      "src/features/dashboard/useDashboard.ts",
      "src/features/device-link/components/AddDevice.test.tsx",
      "src/features/device-link/components/pages.test.tsx",
      "src/features/device-link/data/deviceLink.ts",
      "src/features/device-link/data/flow.test.ts",
      "src/features/extraction/approvedRun.ts",
      "src/features/extraction/judgments.ts",
      "src/features/extraction/runQueries.ts",
      "src/features/paper/Versions.test.tsx",
      "src/features/paper/files.ts",
      "src/features/paper/pdf.ts",
      "src/features/papers/components/Papers.test.tsx",
      "src/features/papers/data/names.test.tsx",
      "src/features/papers/data/papers.ts",
      "src/features/papers/data/screening.ts",
      "src/features/papers/import/data/hits.ts",
      "src/features/protection/ledger.ts",
      "src/features/protocol/data/registrations.ts",
      "src/features/reviewer-workspace/hooks/usePdfFile.ts",
      "src/features/topics/components/CreateTopicDialog.test.tsx",
      "src/features/workbench/chat/SessionDot.tsx",
      "src/features/workbench/entry/useExplorations.ts",
      "src/features/workbench/model-steps/useCalls.ts",
      "src/features/workbench/result/Result.tsx",
      "src/features/workbench/run/query.ts",
      "src/features/workbench/shelf/revisions.ts",
      "src/features/workbench/shell/Workbench.test.tsx",
      "src/features/workbench/sources/data.ts",
      "src/features/workbench/spec/useSpec.ts",
      "src/features/workbench/your-data/usePaperPreview.ts",
      "src/features/workbench/your-data/useRunData.test.tsx",
      "src/features/workbench/your-data/useRunData.ts",
      "src/hooks/useCanSign.ts",
      "src/hooks/useGetUserId.ts",
      "src/hooks/useProps.ts",
      "src/hooks/useTopics.ts",
      "src/lib/passkeyLogin.ts",
      "src/lib/queryClient.test.ts",
    ],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    name: "pending-failures",
    files: ["src/components/Navbar.test.tsx", "src/components/Navbar.tsx"],
    rules: { "no-console": "off" },
  },
);
