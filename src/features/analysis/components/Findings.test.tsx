import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useFindings, useEvidenceQuestions, useSelf, termsPending } = vi.hoisted(() => ({
  termsPending: { value: false },
  useFindings: vi.fn(),
  useEvidenceQuestions: vi.fn(),
  useSelf: vi.fn(),
}));
vi.mock("../hooks/useFindings", () => ({ useFindings }));
vi.mock("../hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf }));
vi.mock("@/features/pdf-reader", () => ({}));
vi.mock("./Effects", () => ({
  default: ({ papers }: { papers: { paperId: string }[] }) => `Effects over ${papers.map((p) => p.paperId).join(",")};`,
}));
vi.mock("@/features/papers", () => ({ PaperLink: ({ paperId }: { paperId: string }) => paperId }));
vi.mock("../hooks/usePlace", async () => {
  const { INITIAL_PLACE } = await import("../model/place");
  return { usePlace: () => [INITIAL_PLACE, vi.fn()] };
});
vi.mock("@/features/extraction", async (original) => {
  const { runTerms } = await import("@metacensus/library-ui");
  return { ...(await original<typeof import("@/features/extraction")>()), useRunTerms: () => ({ terms: runTerms({}), isPending: termsPending.value }) };
});
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/topics/t1/analysis", searchStr: "?run=gone&place=q2" }),
}));
vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

import { codedFailure } from "@/test/codedFailure";
import { runLabel } from "@/features/extraction";
import { hold, question } from "@/test/questions";
import Findings from "./Findings";

const loaded = (data: unknown) => ({ data, error: null, isPending: false, refetch: vi.fn() });
const text = (text: string) => ({ kind: "Text", text });
const cell = (field: string, ...values: object[]) => ({ field, values, evidenceKeys: [] });
const crateRows = [
  { entity: "crate", key: "c1", parentKey: "", cells: [cell("tag", text("A"), text("B")), cell("count", { kind: "Missing", missing: "not_reported" })] },
  { entity: "crate", key: "c2", parentKey: "", cells: [cell("tag", text("C")), cell("span", text("D"))] },
];
const paperOf = (paperId: string, extra: object = {}) => ({ paperId, name: paperId, title: paperId, result: { rows: crateRows }, publicationFileId: "", ...extra });
const found = {
  data: {
    run: { id: "r1", name: "run-1", recorded: "2026-01-01T00:00:00Z" },
    papers: ["a", "b"].map((paperId) => paperOf(paperId)),
    agreed: {},
  },
  error: undefined,
  isPending: false,
  refetch: vi.fn(),
};

beforeEach(() => {
  termsPending.value = false;
  useEvidenceQuestions.mockReturnValue(loaded([]));
  useSelf.mockReturnValue(loaded({ id: "u1" }));
});

const failed = (error: unknown) => ({ data: undefined, error, isPending: false, refetch: vi.fn() });

describe("Findings", () => {
  it("shows its loading state, and no unread words, while the run's vocabularies are pending", () => {
    useFindings.mockReturnValue(found);
    termsPending.value = true;
    const markup = renderToStaticMarkup(<Findings topicId="t1" />);
    expect(markup).toContain("Loading the run&#x27;s results");
    expect(markup).not.toContain("Effects over");
    expect(markup).not.toContain("Paper by paper");
  });

  it.each([
    [503, "unavailable", "Run results are not available yet."],
    [501, "unimplemented", "Run results are not available yet."],
    [403, "not_member", "Only this topic&#x27;s members can see its run results."],
  ])("shows a %i %s as a notice, with no Try again", (status, code, words) => {
    useFindings.mockReturnValue(failed(codedFailure("GET", "/topic/t1/run", status, code)));
    const markup = renderToStaticMarkup(<Findings topicId="t1" />);
    expect(markup).toContain(words);
    expect(markup).not.toContain("Try again");
  });

  it("keeps Try again on a transient failure", () => {
    useFindings.mockReturnValue(failed(codedFailure("GET", "/topic/t1/run", 500, "internal")));
    expect(renderToStaticMarkup(<Findings topicId="t1" />)).toContain("Try again");
  });

  it.each([
    ["none", "No run yet."],
    ["unsealed", "No sealed run yet."],
    ["unknown", "Unknown run."],
  ] as const)("says why no run is shown: %s", (why, words) => {
    useFindings.mockReturnValue({ data: null, why, error: undefined, isPending: false, refetch: vi.fn() });
    const html = renderToStaticMarkup(<Findings topicId="t1" />);
    expect(html).toContain(words);
    expect(html.includes("Show the newest sealed run")).toBe(why === "unknown");
    if (why === "unknown") expect(html).toContain('href="/topics/t1/analysis?place=q2"');
  });

  it("labels a run with no recorded time by its name alone", () => {
    const run = { name: "synthetic-workshop", recorded: undefined };
    useFindings.mockReturnValue({ data: { run, papers: [], agreed: [] }, error: undefined, isPending: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<Findings topicId="t1" />);
    expect(markup).toContain("From run synthetic-workshop.");
    expect(markup).not.toContain("Invalid Date");
  });

  it("labels a run with a recorded time by its name and the time", () => {
    useFindings.mockReturnValue(found);
    expect(renderToStaticMarkup(<Findings topicId="t1" />)).toContain(`From run ${runLabel(found.data.run)}.`);
  });

  describe("paper by paper", () => {
    const papers = [
      paperOf("read"),
      paperOf("failed", { result: undefined, unread: "failed" }),
      paperOf("empty", { result: { rows: [] } }),
    ];
    const view = () => {
      useFindings.mockReturnValue({ ...found, data: { ...found.data, papers } });
      return renderToStaticMarkup(<Findings topicId="t1" />);
    };

    /** A paper's Records and Answers cells. */
    const columnsOf = (markup: string, paperId: string) => {
      const row = markup.split("<tr").find((tr) => tr.includes(`data-key="row·${paperId}"`)) ?? "";
      const cells = [...row.matchAll(/data-column-index="(\d)"[^>]*><span class="mc-data-table-cell">(.*?)<\/span><\/td>/g)];
      const text = (column: string) => cells.find((m) => m[1] === column)?.[2]?.replace(/<[^>]*>/g, "");
      return [text("2"), text("3")];
    };

    it("counts a read paper's rows and values, a list cell once and Missing not at all, with a toggle", () => {
      const markup = view();
      expect(markup).toContain("Show findings for read");
      expect(columnsOf(markup, "read")).toEqual(["2 records", "3 answers"]);
    });

    it("names the column for what it counts", () => {
      expect(view()).toContain("Answers found");
    });

    it("gives an unread paper its reason and no toggle, and a paper with no rows a zero and no button", () => {
      const markup = view();
      expect(markup).toContain("The run could not read it.");
      expect(markup).not.toContain("Show findings for failed");
      expect(markup).not.toContain("Show findings for empty");
      expect(columnsOf(markup, "failed")).toEqual(["Not read", "Not read"]);
      expect(columnsOf(markup, "empty")).toEqual(["0 records", "0 answers"]);
    });

    it("links each paper to its place in Data over the run", () => {
      const markup = view();
      for (const id of ["read", "failed", "empty"])
        expect(markup).toContain(`href="/topics/t1/topic-review/data?mode=table&amp;open=${id}&amp;paper=${id}&amp;run=r1"`);
      expect(markup).toContain('aria-label="Open read in Data"');
    });
  });

  describe("before every holder of a question has submitted", () => {
    const view = () => renderToStaticMarkup(<Findings topicId="t1" />);

    it("hides a holder's open question's paper, says why, and leaves it out of the effects", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue(loaded([question("q1", ["a"], [hold("u1"), hold("u2", "2026-01-01T00:00:00Z")])]));
      const markup = view();
      expect(markup).toContain("1 paper is hidden from the effects.");
      expect(markup).toContain("Hidden until every holder of");
      expect(markup).toContain("Question q1?");
      expect(markup).toContain("Effects over b;");
      expect(markup).not.toContain("Show findings for a");
      expect(markup).toContain("Show findings for b");
      expect(markup).not.toContain("open=a&amp;");
      expect(markup).toContain("open=b&amp;");
    });

    it("shows every paper once every holder has submitted", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue(
        loaded([question("q1", ["a"], [hold("u1", "2026-01-01T00:00:00Z"), hold("u2", "2026-01-02T00:00:00Z")])]),
      );
      const markup = view();
      expect(markup).not.toContain("hidden from the effects");
      expect(markup).toContain("Effects over a,b;");
    });

    it("shows every paper to a member who holds nothing", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue(loaded([question("q1", ["a"], [hold("u2")])]));
      expect(view()).toContain("Effects over a,b;");
    });

    it("waits on the questions, and shows an error with retry when they fail to read", () => {
      useFindings.mockReturnValue(found);
      useEvidenceQuestions.mockReturnValue({ data: undefined, error: null, isPending: true, refetch: vi.fn() });
      expect(view()).not.toContain("Effects over");
      useEvidenceQuestions.mockReturnValue({ data: undefined, error: new Error("x"), isPending: false, refetch: vi.fn() });
      const markup = view();
      expect(markup).toContain("Try again");
      expect(markup).not.toContain("Effects over");
    });
  });
});
