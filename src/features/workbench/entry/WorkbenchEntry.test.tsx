import { ApiError } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { latestSpecs, sampleFixture } from "../fake/fixtures";
import { explorations } from "./model";

const { useDataSets, useExplorations, useCreateSpec, navigate } = vi.hoisted(() => ({
  useDataSets: vi.fn(),
  useCreateSpec: vi.fn(),
  useExplorations: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("./useDataSets", () => ({ useDataSets }));
vi.mock("./useExplorations", () => ({ useExplorations }));
vi.mock("../spec/useSpec", () => ({ useCreateSpec }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf: () => ({ data: { id: "u1" }, isPending: false }) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ to, params, children, ...rest }: { to: string; params?: Record<string, string>; children: React.ReactNode }) => (
    <a href={to.replace(/\$(\w+)/g, (_, key: string) => params?.[key] ?? "")} {...rest}>
      {children}
    </a>
  ),
}));

import WorkbenchEntry from "./WorkbenchEntry";

const { specs, analyses } = sampleFixture();
const rows = explorations(latestSpecs({ specs }), analyses);
const loaded = { rows, ownerName: (id: string) => (id === "u1" ? "Ada" : "Bo"), isPending: false, error: undefined, refetch: vi.fn() };
const oneRun = { dataSets: [{ runId: "run-1", name: "PLUGS2 run 1", rows: 9, fields: 3, papers: 4 }], isPending: false, error: undefined, refetch: vi.fn() };

describe("the Workbench entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDataSets.mockReturnValue(oneRun);
    useExplorations.mockReturnValue(loaded);
    useCreateSpec.mockReturnValue({ isPending: false, error: null, mutate: vi.fn() });
  });

  it("titles the page, lists each data set with its counts, and fixes the sandbox's caption", () => {
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toMatch(/<h1[^>]*>.*New exploration.*<\/h1>/);
    expect(markup).toContain('type="radio"');
    expect(markup).toContain("PLUGS2 run 1");
    expect(markup).toContain("9 rows · 3 fields · 4 papers");
    expect(markup).toContain("Python");
    expect(markup).toContain("Fixed for this exploration.");
  });

  it("offers a run with no schema yet, disabled, saying why", () => {
    useDataSets.mockReturnValue({ ...oneRun, dataSets: [{ runId: "run-3", name: "Unread run", papers: 0 }] });
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toContain("No schema yet, so it can&#x27;t be explored.");
    expect(markup).toMatch(/<input[^>]*type="radio"[^>]*disabled|<input[^>]*disabled[^>]*type="radio"/);
  });

  it("disables Start until a data set is chosen", () => {
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Start<\/button>/);
    expect(markup).not.toMatch(/name="data-set"[^>]*checked/);
  });

  it("says why a refused create did not start the exploration, and stays on the page", () => {
    useCreateSpec.mockReturnValue({
      isPending: false,
      error: new ApiError("POST", "/topic/t1/analysis-spec", 422, JSON.stringify({ error: "The run has no schema.", code: "invalid_content" })),
      mutate: vi.fn(),
    });
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toContain("The exploration was not created: The run has no schema.");
    expect(markup).toContain("PLUGS2 run 1");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("lists a past exploration with no question yet as New exploration", () => {
    useExplorations.mockReturnValue({ ...loaded, rows: [{ ...rows[0]!, name: "New exploration" }] });
    expect(renderToStaticMarkup(<WorkbenchEntry topicId="t1" />)).toContain("New exploration");
  });

  it("says data sets are not available yet when the run routes answer 501", () => {
    useDataSets.mockReturnValue({
      ...oneRun,
      dataSets: [],
      error: new ApiError("GET", "/topic/t1/run", 501, JSON.stringify({ error: "", code: "unimplemented" })),
    });
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toContain("Data sets are not available yet.");
    expect(markup).not.toContain("Try again");
  });

  it("says no extraction run exists, and offers no Start, when the topic has no data set", () => {
    useDataSets.mockReturnValue({ ...oneRun, dataSets: [] });
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toContain("This topic has no extraction run yet.");
    expect(markup).not.toContain(">Start<");
  });

  it("lists the caller's explorations under Yours, each opening its own address", () => {
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toContain("Past explorations");
    expect(markup).toContain("Yours");
    expect(markup).toContain("Everyone&#x27;s");
    expect(markup).toContain('href="/topics/t1/topic-workbench/as3"');
    expect(markup).toContain('href="/topics/t1/topic-workbench/as1"');
    expect(markup).not.toContain("topic-workbench/as2");
    expect(markup).toContain("Does the variant raise toxicity?");
    expect(markup).toContain("PLUGS2 run 1 · Python · 1 result · Ada · 1 Apr 2026");
    expect(markup).toContain("PLUGS2 run 1 · Not run yet · No results · Ada · 1 Feb 2026");
  });

  it("says not available yet, with no Try again, when the Analysis routes answer 501", () => {
    useExplorations.mockReturnValue({
      ...loaded,
      rows: undefined,
      error: new ApiError("GET", "/topic/t1/analysis-spec", 501, JSON.stringify({ error: "", code: "unimplemented" })),
    });
    const markup = renderToStaticMarkup(<WorkbenchEntry topicId="t1" />);
    expect(markup).toContain("Explorations are not available yet.");
    expect(markup).not.toContain("Try again");
  });

  it("says there are no explorations when the list is empty", () => {
    useExplorations.mockReturnValue({ ...loaded, rows: [] });
    expect(renderToStaticMarkup(<WorkbenchEntry topicId="t1" />)).toContain("You have not explored this topic yet.");
  });
});
