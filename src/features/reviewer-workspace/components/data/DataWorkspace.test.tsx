import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SchemaIndex } from "@/features/reviewer-workspace/model/schemaSelect";

const mocks = vi.hoisted(() => ({
  useEvidenceQuestions: vi.fn(),
  useSelf: vi.fn(),
}));
vi.mock("@/features/analysis/hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions: mocks.useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf: mocks.useSelf }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQuery: () => ({
    isPending: false,
    isError: false,
    data: { run_id: "r1", papers: [{ paper_id: "a", row_count: 3 }, { paper_id: "b", row_count: 2 }] } satisfies SchemaIndex,
  }),
  useQueryClient: () => ({}),
}));
vi.mock("@/features/reviewer-workspace/data/api-schema", () => ({
  useSchemaGroups: () => ({ groups: [], run: {}, isError: false, isLoading: false, vocabulariesFailed: false }),
  useRunResults: () => ({ results: [{ rows: [] }, { rows: [] }], failed: false }),
}));
vi.mock("@/features/reviewer-workspace/data/api", () => ({
  NO_LABELS: {},
  fetchSchemaIndex: vi.fn(),
  withCategoryCounts: (index: SchemaIndex, _c: unknown, results: unknown[]) => ({
    ...index,
    papers: index.papers.map((paper, i) => (results[i] ? { ...paper, categories: { counted: {} } } : paper)),
  }),
}));
vi.mock("@/features/reviewer-workspace/hooks/useRunSnapshot", () => ({
  reviewerWorkspaceQueryKeys: { schemaIndex: () => [] },
  useRunSnapshot: () => ({
    runId: "r1",
    manifestQuery: { data: { papers: [{ paper_id: "a" }, { paper_id: "b" }] }, isError: false, isLoading: false },
    runLabelsQuery: { data: {}, isPending: false },
  }),
}));
vi.mock("@/features/reviewer-workspace/hooks/useApprovedRun", () => ({ useApprovedRun: () => ({}) }));
vi.mock("@/features/reviewer-workspace/hooks/useMemberName", () => ({ useMemberName: () => () => "" }));
vi.mock("@/features/papers", () => ({ useTopicPapers: () => ({ name: (id: string) => id }) }));
vi.mock("./PaperTree", () => ({ default: ({ paper }: { paper: { paper_id: string } }) => `tree of ${paper.paper_id};` }));
vi.mock("./SchemaSelect", () => ({
  INITIAL_SELECT_STATE: { scope: "all", scopePaper: "", group: "", combine: "all", sort: "matches", expanded: [], selection: {}, onlySelection: false },
  default: ({ index, withheld, renderPaper }: { index: SchemaIndex; withheld: Set<string>; renderPaper: (id: string) => React.ReactNode }) =>
    `${index.papers.map((p) => `${p.paper_id}:${p.categories ? "counted" : "reading"}:${p.row_count};${withheld.has(p.paper_id) ? "withheld;" : ""}${renderToStaticMarkup(<>{renderPaper(p.paper_id)}</>)}`).join("|")}`,
}));

import { hold, question } from "@/test/questions";
import DataWorkspace from "./DataWorkspace";

const loaded = (data: unknown) => ({ data, error: null, isPending: false, refetch: vi.fn() });
const view = () => renderToStaticMarkup(<DataWorkspace topicId="t1" />);

describe("Data's table", () => {
  beforeEach(() => mocks.useSelf.mockReturnValue(loaded({ id: "u1" })));

  it("gives a withheld paper the reason and no counts, and is not still reading it", () => {
    mocks.useEvidenceQuestions.mockReturnValue(loaded([question("q1", ["a"], [hold("u1")])]));
    const markup = view();
    expect(markup).toContain("a:counted:0;withheld;");
    expect(markup).toContain("Question q1?");
    expect(markup).not.toContain("tree of a;");
    expect(markup).toContain("b:counted:2;tree of b;");
  });

  it("shows every paper's tree when nothing is withheld", () => {
    mocks.useEvidenceQuestions.mockReturnValue(loaded([]));
    const markup = view();
    expect(markup).toContain("tree of a;");
    expect(markup).toContain("tree of b;");
  });

  it("waits on the questions, with no table and no tree", () => {
    mocks.useEvidenceQuestions.mockReturnValue({ data: undefined, error: null, isPending: true, refetch: vi.fn() });
    const markup = view();
    expect(markup).toContain("Loading extracted data");
    expect(markup).not.toContain("tree of");
    expect(markup).not.toContain("counted");
  });

  it("shows an error with retry and no table when the questions fail to read", () => {
    mocks.useEvidenceQuestions.mockReturnValue({ data: undefined, error: new Error("x"), isPending: false, refetch: vi.fn() });
    const markup = view();
    expect(markup).toContain("Try again");
    expect(markup).not.toContain("tree of");
  });
});
