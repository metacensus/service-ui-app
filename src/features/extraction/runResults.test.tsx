import { ApiError, type Question, type Result, type ResultSummary, type ReviewSet, type Run } from "@metacensus/library-api";
import { Excerpt, runEntityName, runTerms } from "@metacensus/library-ui";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import resultJson from "./testdata/Result.json";
import resultListJson from "./testdata/ResultList.json";
import reviewSetJson from "./testdata/ReviewSet.json";
import runWideJson from "./testdata/ReviewSet-run-wide.json";
import runJson from "./testdata/Run.json";

const { useQuery } = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-query")>()), useQuery }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (l: { pathname: string; searchStr: string }) => unknown }) => select({ pathname: "/", searchStr: "" }),
}));
vi.mock("@/features/papers", () => ({ papersQuery: () => ({}), useTopicPapers: () => ({ name: (id: string) => `Name of ${id}` }) }));
vi.mock("@/features/paper/files", () => ({ filesQuery: () => ({}), fileSource: vi.fn() }));

const { useSelf, held } = vi.hoisted(() => ({ useSelf: vi.fn(), held: { read: undefined as undefined | (() => unknown) } }));
vi.mock("./runQueries", async (importOriginal) => {
  const original = await importOriginal<typeof import("./runQueries")>();
  return { ...original, useRunResults: (...args: Parameters<typeof original.useRunResults>) => held.read?.() ?? original.useRunResults(...args) };
});
vi.mock("@/hooks/useGetUserId", () => ({ useSelf }));
vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

import { hold, question } from "@/test/questions";
import { RunResults, RunResultsView } from "./RunResults";
import { retryUnlessRefused } from "./queries";
import {
  cellSubject,
  pickerRuns,
  resultsIndex,
  resultsPapers,
  runEvidence as evidenceIn,
  runResultsData,
  runSelection,
  cellText,
  termsOf,
  type RunResultsData,
} from "./runModel";

// library-api's golden examples at v0.34.0, `go/contract/testdata/run/`.
const run: Run = runJson as Run;
const result = resultJson as Result;
const summaries = resultListJson.items as ResultSummary[];
const paperId = result.paperId;
const sets = [reviewSetJson, runWideJson] as ReviewSet[];

const unread = runTerms({});
const runEvidence = (args: Omit<Parameters<typeof evidenceIn>[0], "terms">) => evidenceIn({ ...args, terms: unread });

const ready = (id = paperId) => runResultsData(run, id === paperId ? result : null, sets, id);

const evidenceOf = (data: RunResultsData, title = "A trial") =>
  runEvidence({ paperId, title, name: "2021 Trial", result: data.result, items: [...data.paperItems, ...data.runWideItems] });

describe("runResultsData", () => {
  it("holds the paper's result, and the chosen items of the paper's set and of the run-wide set", () => {
    const data = ready();
    expect(data.result?.id).toBe(result.id);
    const selectedKeys = (set: ReviewSet) => set.reviewItems.filter((i) => i.selected).map((i) => i.key);
    expect(data.paperItems.map((i) => i.key)).toEqual(selectedKeys(reviewSetJson as ReviewSet));
    expect(data.runWideItems.map((i) => i.key)).toEqual(selectedKeys(runWideJson as ReviewSet));
  });

  it("holds no result for a paper the run did not read", () => {
    expect(ready("other").result).toBeNull();
  });
});

describe("pickerRuns", () => {
  const named = (id: string, name: string, recorded: string) => ({ ...run, id, name, recorded });

  it("lists the named runs newest first, then the loads a raw archive path names, newest first, hiding none", () => {
    const runs = [
      named("a", "run-1", "2026-10-01T00:00:00Z"),
      named("b", "archive/2026-09/load", "2026-09-01T00:00:00Z"),
      named("c", "run-2", "2026-12-01T00:00:00Z"),
      named("d", "archive/2026-11/load", "2026-11-01T00:00:00Z"),
    ];
    const { named: recent, earlier } = pickerRuns(runs);
    expect(recent.map((r) => r.id)).toEqual(["c", "a"]);
    expect(earlier.map((r) => r.id)).toEqual(["d", "b"]);
  });
});

describe("runSelection", () => {
  const older = { ...run, id: "run-0", recorded: "2026-11-01T00:00:00Z" };
  const unsealed = (r: Run): Run => ({ ...r, seal: undefined });
  const idOf = (runs: Run[], runId?: string) => runSelection(runs, runId).run?.id;

  it("is the newest sealed run without an id, and the run an id names with one", () => {
    expect(idOf([older, run])).toBe(run.id);
    expect(idOf([older, run], older.id)).toBe(older.id);
  });

  it("reads the newest sealed run, not a newer one still being written", () => {
    const writing = { ...run, id: "run-writing", recorded: "2026-12-20T00:00:00Z", seal: undefined };
    expect(idOf([older, run, writing])).toBe(run.id);
    expect(idOf([older, run, writing], writing.id)).toBe(writing.id);
  });

  it("ranks a run with no recorded time last, however early it is listed", () => {
    const unrecorded = { ...run, id: "run-unrecorded", recorded: undefined };
    expect(idOf([unrecorded, older])).toBe(older.id);
    expect(idOf([older, unrecorded])).toBe(older.id);
  });

  it("gives no reason when a run is selected", () => {
    expect(runSelection([older, run])).toEqual({ run });
  });

  it("says none for a topic with no run", () => {
    expect(runSelection([])).toEqual({ run: null, why: "none" });
  });

  it("says unsealed when the topic has runs and none is sealed, and still names the unsealed run an id picks", () => {
    const writing = unsealed(run);
    expect(runSelection([writing, unsealed(older)])).toEqual({ run: null, why: "unsealed" });
    expect(idOf([writing], writing.id)).toBe(writing.id);
  });

  it("says unknown for an id the topic has no run by, whether or not a run is sealed", () => {
    expect(runSelection([run], "elsewhere")).toEqual({ run: null, why: "unknown" });
    expect(runSelection([unsealed(run)], "elsewhere")).toEqual({ run: null, why: "unknown" });
    expect(runSelection([], "elsewhere")).toEqual({ run: null, why: "unknown" });
  });
});

describe("resultsPapers", () => {
  it("lists each paper the run holds results for once, in the run's order", () => {
    const second = { ...summaries[0], id: "result-2", paperId: "p2" };
    const again = { ...summaries[0], id: "result-3" };
    expect(resultsPapers([summaries[0], second, again])).toEqual([paperId, "p2"]);
  });
});

describe("resultsIndex", () => {
  it("names each paper with the topic's name for it", () => {
    expect(resultsIndex(["p1", "p2"], (id) => `Name of ${id}`)).toEqual([
      { paperId: "p1", name: "Name of p1" },
      { paperId: "p2", name: "Name of p2" },
    ]);
  });
});

describe("runEvidence", () => {
  it("draws each place as approximate: a quote as quoted from the paper, a table by where the paper puts it, none as not found", () => {
    const ev = evidenceOf(ready());
    const excerpt = (key: string) =>
      renderToStaticMarkup(<Excerpt place={ev.places.find((p) => p.id === key)!} source={ev.sources[0]} />);
    const [quote, table] = ["counts", "label"].map(excerpt);
    expect(quote).toContain(`<q class="mc-excerpt-quote">${result.evidence[0].text}</q>`);
    expect(table).toContain(result.evidence[1].text);
    for (const markup of [quote, table]) {
      expect(markup).toContain("Approximate");
      expect(markup).not.toContain("Not found");
      expect(markup).not.toContain("Nothing in this paper matches");
    }
  });

  it("links each cell to the places its evidence keys name", () => {
    const ev = evidenceOf(ready());
    expect(ev.places.map((p) => p.id)).toEqual(result.evidence.map((e) => e.key));
    const cell = result.rows[0].cells.find((c) => c.evidenceKeys.length > 0)!;
    const subject = cellSubject(result.rows[0].key, cell.field);
    expect(ev.links.filter((l) => l.subject === subject).map((l) => l.place)).toEqual(cell.evidenceKeys);
  });

  it("keys the source by the PDF's digest and carries the PDF, or keys it by the paper's id without one", () => {
    const pdf = { url: "/file", sha256: "abc" };
    const withPdf = runEvidence({ paperId, title: "A trial", name: "2021 Trial", result, pdf });
    expect(withPdf.sources).toEqual([{ sha256: "abc", title: "A trial", cite: "2021 Trial", pdf }]);
    expect(new Set(withPdf.places.map((p) => p.source))).toEqual(new Set(["abc"]));
    expect(runEvidence({ paperId, title: "A trial", name: "2021 Trial", result }).sources[0].sha256).toBe(paperId);
  });
});

describe("cellText", () => {
  const cell = (values: object[]) => ({ field: "f", values, evidenceKeys: [], derivations: [] }) as never;
  const word = (fields: object) => ({ kind: "Text", text: "", number: "", flag: false, missing: "", ...fields });
  const colours = [{ name: "colour", entries: [{ id: "scarlet", label: "Scarlet" }], retired: [{ oldId: "crimson", reason: "merged", replacedBy: "scarlet" }] }];

  it("says the quantity as printed, and a missing value's reason in words", () => {
    const quantity = result.rows[0].cells.find((c) => c.values[0].quantity)!;
    expect(cellText(quantity as never, unread)).toContain(quantity.values[0].quantity!.asPrinted);
    expect(cellText(cell([word({ kind: "Missing", missing: "not_reported" })]), unread)).toBe("Not reported");
  });

  it("reads a retired entry as the one that replaced it", () => {
    const terms = termsOf(run, colours as never);
    const crimson = cell([word({ kind: "Term", term: { vocabulary: "colour", id: "crimson", printed: "" } })]);
    expect(cellText(crimson, terms)).toBe("Scarlet");
  });
});

describe("RunResultsView", () => {
  it("lists the paper's rows with their values, and the paper's and the run's review sets as their own lists", () => {
    const markup = renderToStaticMarkup(<RunResultsView data={ready()} paperId={paperId} paperTitle="A trial" paperName="2021 Trial" terms={unread} />);
    expect(markup).toContain(runEntityName(result.rows[0].entity));
    expect(markup).toMatch(/<h2[^>]*>Review set<\/h2>/);
    expect(markup).toMatch(/<h2[^>]*>Run-wide review set<\/h2>/);
    expect(markup).toContain("foil");
  });

  it("names each review item's kind and tier in a member's words, and says what it covers, never its key", () => {
    const covered = { ...result, rows: [{ entity: "colour_batch", key: "b1", parentKey: "", cells: [] }] };
    const item = (key: string, kind: string, tier = "") => ({
      ...(reviewSetJson as ReviewSet).reviewItems[0],
      key,
      kind,
      tier,
      summary: "",
      covers: [{ rowKey: "b1", field: "colour_batch.shade" }],
    });
    const data = {
      run,
      result: covered,
      paperItems: [item('["colour","crimson"]', "low_confidence"), item("pair", "conflict", "hue_split")],
      runWideItems: [{ ...item("wide", "rule"), covers: [{ rowKey: "elsewhere", field: "colour_batch.tone" }] }, { ...item("bare", "rule"), covers: [] }],
    };
    const markup = renderToStaticMarkup(<RunResultsView data={data} paperId={paperId} paperTitle="A trial" paperName="2021 Trial" terms={unread} />);
    const review = markup.slice(markup.indexOf("Review set")).replace(/<[^>]*>/g, " ");
    expect(review).toContain("Low-confidence reading");
    expect(review).toContain("Hue split");
    expect(review).toMatch(/\bshade\b/);
    expect(review).toContain("colour batch.tone");
    for (const raw of ["crimson", "low_confidence", "hue_split", "colour_batch"]) expect(review.toLowerCase()).not.toContain(raw);
  });

  it("gives an item with no words of its own and no covers its kind's title and no body", () => {
    const bare = { ...(runWideJson as ReviewSet).reviewItems[0], key: "bare", kind: "rule", summary: "", covers: [] };
    const card = (items: typeof bare[]) =>
      renderToStaticMarkup(<RunResultsView data={{ run, result, paperItems: [], runWideItems: items }} paperId={paperId} paperTitle="A trial" paperName="2021 Trial" terms={unread} />).split("Run-wide review set")[1];
    expect(card([bare])).toContain("Rule");
    expect(card([bare])).not.toContain("mc-card-body");
    expect(card([{ ...bare, summary: "said" }])).toContain("mc-card-body");
  });

  it("names a retired entry, a field and an entity in a member's words", () => {
    const colours = [{ name: "colour", entries: [{ id: "scarlet", label: "Scarlet" }], retired: [{ oldId: "crimson", reason: "merged", replacedBy: "scarlet" }] }];
    const row = {
      entity: "colour_batch",
      key: "c1",
      parentKey: "",
      cells: [
        { field: "main_colour", values: [{ kind: "Term", text: "", number: "", flag: false, missing: "", term: { vocabulary: "colour", id: "crimson", printed: "" } }], evidenceKeys: [], derivations: [] },
        { field: "colour_batch.note", values: [{ kind: "Missing", text: "", number: "", flag: false, missing: "not_reported" }], evidenceKeys: [], derivations: [] },
      ],
    };
    const data = { ...ready(), result: { ...result, rows: [row], evidence: [] } } as unknown as RunResultsData;
    const markup = renderToStaticMarkup(
      <RunResultsView data={data} paperId={paperId} paperTitle="A trial" paperName="2021 Trial" terms={termsOf(run, colours as never)} />,
    );
    expect(markup).toContain("Scarlet");
    expect(markup).toContain("Not reported");
    expect(markup).toContain("main colour");
    expect(markup).toContain(">note<");
    expect(markup).not.toMatch(/crimson|colour_batch|not_reported|main_colour/);
  });

  it("says the paper has no rows when the run has no result for it", () => {
    const markup = renderToStaticMarkup(<RunResultsView data={ready("other")} paperId="other" paperTitle="B" paperName="2021 Other" terms={unread} />);
    expect(markup).toContain("No rows for this paper");
  });
});

describe("RunResults", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held.read = undefined;
    useSelf.mockReturnValue({ data: { id: "u1" }, error: null, isPending: false });
  });
  const view = () => renderToStaticMarkup(<RunResults topicId="t1" paperId={paperId} paperTitle="A trial" />);
  const failure = (status: number, code: string) =>
    new ApiError("GET", "/topic/t1/run", status, JSON.stringify({ error: "", code }));

  it.each([
    [501, "unimplemented"],
    [503, "unavailable"],
  ])("says run results are not available yet when the routes answer %i %s", (status, code) => {
    useQuery.mockReturnValue({ data: undefined, error: failure(status, code), isPending: false, refetch: vi.fn() });
    const markup = view();
    expect(markup).toContain("Run results are not available yet.");
    expect(markup).not.toContain("could not be loaded");
  });

  it("tells a non-member that only members can read the run results, with no retry offered", () => {
    useQuery.mockReturnValue({ data: undefined, error: failure(403, "not_member"), isPending: false, refetch: vi.fn() });
    const markup = view();
    expect(markup).toContain("Only this topic&#x27;s members can see its run results.");
    expect(markup).not.toContain("Try again");
  });

  it("retries only what neither a refusal nor a 4xx answers", () => {
    useQuery.mockReturnValue({ data: undefined, error: null, isPending: true, refetch: vi.fn() });
    view();
    expect(useQuery.mock.calls[0][0].retry).toBe(retryUnlessRefused);
  });

  it("reads a refusal by its code, not its status", () => {
    useQuery.mockReturnValue({ data: undefined, error: failure(503, "other"), isPending: false, refetch: vi.fn() });
    expect(view()).toContain("could not be loaded");
  });

  it.each([
    ["none", "No run yet."],
    ["unsealed", "No sealed run yet."],
    ["unknown", "Unknown run."],
  ] as const)("says why no run is shown: %s", (why, words) => {
    held.read = () => ({ data: null, error: null, isPending: false, refetch: vi.fn() });
    useQuery.mockImplementation((options: { queryKey?: unknown[] }) => ({
      data: options.queryKey?.[0] === "runs" ? { run: null, why } : [],
      error: null,
      isPending: false,
      refetch: vi.fn(),
    }));
    const html = view();
    expect(html).toContain(words);
    expect(html.includes("Show the newest sealed run")).toBe(why === "unknown");
  });

  describe("before every holder of a question has submitted", () => {
    const read = (questions: Question[], userId = "u1") => {
      useSelf.mockReturnValue({ data: { id: userId }, error: null, isPending: false });
      held.read = () => ({ data: ready(), error: null, isPending: false, refetch: vi.fn() });
      useQuery.mockReturnValue({ data: questions, error: null, isPending: false, refetch: vi.fn() });
      return view();
    };

    it("hides the paper's rows and review lists from a holder, and says why", () => {
      const markup = read([question("q1", [paperId], [hold("u1"), hold("u2", "2026-01-01T00:00:00Z")])]);
      expect(markup).toContain("Hidden until every holder of");
      expect(markup).toContain("Question q1?");
      expect(markup).not.toContain(result.rows[0].entity);
      expect(markup).not.toContain("Review set");
    });

    it("shows the paper once every holder has submitted", () => {
      const markup = read([question("q1", [paperId], [hold("u1", "2026-01-01T00:00:00Z"), hold("u2", "2026-01-02T00:00:00Z")])]);
      expect(markup).toContain(runEntityName(result.rows[0].entity));
      expect(markup).not.toContain("Hidden until");
    });

    it("waits on the questions, then shows an error with retry and no values when they fail to read", () => {
      held.read = () => ({ data: ready(), error: null, isPending: false, refetch: vi.fn() });
      useQuery.mockReturnValue({ data: undefined, error: null, isPending: true, refetch: vi.fn() });
      let markup = view();
      expect(markup).toContain("Loading the run");
      expect(markup).not.toContain(result.rows[0].entity);
      useQuery.mockReturnValue({ data: undefined, error: new Error("x"), isPending: false, refetch: vi.fn() });
      markup = view();
      expect(markup).toContain("Try again");
      expect(markup).not.toContain(result.rows[0].entity);
    });

    it("shows the paper to a member who holds nothing", () => {
      const markup = read([question("q1", [paperId], [hold("u2")])]);
      expect(markup).toContain(runEntityName(result.rows[0].entity));
    });
  });
});
