import { defineConfig, globalIgnores } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";
import tseslint from "typescript-eslint";

// A query key is written once, in its feature's queries.ts or keys.ts, as a queryOptions factory keyed [entity, ...params]; every other file reads it through the factory's .queryKey.
const viaFactory = "Read the key from its queryOptions factory in the feature's queries.ts or keys.ts.";
// A literal key array, bare or under one or two type wrappers (`as`, `satisfies`, `<T>`), as in `[..] as const satisfies T`.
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

  // The ratchet: each pending-* block lists the files that fail its rules today, and the change that fixes them deletes the block.
  {
    name: "pending-a11y",
    files: [
      "src/features/analysis/components/AllQuestions.test.tsx",
      "src/features/analysis/components/Review.test.tsx",
      "src/features/analysis/components/questionViews.test.tsx",
      "src/features/consensus-statements/StatementCard.tsx",
      "src/features/consensus-statements/VoteForm.tsx",
      "src/features/reviewer-workspace/components/schema/RowsTab.tsx",
      "src/features/topics/components/TopicList.tsx",
      "src/features/workbench/chat/SessionDot.tsx",
      "src/features/workbench/fake/paperLink.tsx",
      "src/features/workbench/model-steps/ModelSteps.tsx",
      "src/features/workbench/proposals/ProposalBlock.tsx",
      "src/features/workbench/your-data/PartEditor.tsx",
    ],
    rules: {
      "jsx-a11y/anchor-has-content": "off",
      "jsx-a11y/anchor-is-valid": "off",
      "jsx-a11y/interactive-supports-focus": "off",
      "jsx-a11y/no-autofocus": "off",
      "jsx-a11y/no-noninteractive-element-interactions": "off",
      "jsx-a11y/no-noninteractive-tabindex": "off",
      "jsx-a11y/no-redundant-roles": "off",
      "jsx-a11y/no-static-element-interactions": "off",
    },
  },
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
