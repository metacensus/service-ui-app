import { AnalysisNotPoolable_Reason, AnalysisSpec_Change_Kind, AnalysisSpec_Part, Value_Kind, type AnalysisSpec } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { titled } from "../fake/paperLink";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EFFECT, SPEC, TITLES, studiesFixture, uncountedFixture } from "./fixtures";
import { SPEC as COUNTS, derivedCountsFixture, armKey } from "../your-data/derivedFixtures";
import type { Fit } from "../your-data/model";
import { NO_STUDY, studyRows } from "./model";
import { termsOf } from "@/features/extraction";
import { StudiesView, type StudiesViewProps } from "./Studies";

vi.mock("@/features/papers", async (importOriginal) =>
  (await import("../fake/paperLink")).withPaperLink(await importOriginal<typeof import("@/features/papers")>(), TITLES),
);

const fixture = studiesFixture();
const spec = fixture.specs.find((s) => s.id === SPEC)!;
const results = new Map(fixture.results.map((r) => [r.paperId, r]));
const known = { comparability: spec.comparability, inclusion: spec.preview?.inclusion };

const props = (over: Partial<StudiesViewProps> = {}): StudiesViewProps => ({
  view: "studies",
  onViewChange: vi.fn(),
  studies: spec.comparability!.studies,
  onGoToCounts: vi.fn(),
  inclusion: spec.preview!.inclusion!,
  notPoolable: [],
  confirmation: undefined,
  rows: studyRows(spec.comparability, known, results),
  choices: 4,
  topicId: "t1",
  name: titled(TITLES),
  run: fixture.runs[0],
  terms: termsOf(fixture.runs[0], fixture.vocabularies),
  results,
  folded: false,
  onReopen: vi.fn(),
  onLeaveOut: vi.fn(),
  onLeaveOutAll: vi.fn(),
  onPutBack: vi.fn(),
  onConfirm: vi.fn(),
  busy: false,
  ...over,
});

const markup = (over?: Partial<StudiesViewProps>) => renderToStaticMarkup(<StudiesView {...props(over)} />);

describe("the studies list", () => {
  it("counts what the revision keeps, whether it can be pooled and whether it is confirmed", () => {
    const html = markup();
    expect(html).toContain("3 studies");
    expect(html).toContain("6 candidate rows in 5 papers");
    expect(html).toContain("Can be pooled");
    expect(html).toContain("Not confirmed");
  });

  it("says why the studies cannot be pooled", () => {
    expect(markup({ notPoolable: [AnalysisNotPoolable_Reason.FewerThanTwoStudies] })).toContain("Cannot be pooled: fewer than two studies");
  });

  it("draws a row per study with its state, and a left-out study's reason, and no estimate, interval or number column without counts", () => {
    const html = markup();
    for (const title of Object.values(TITLES)) expect(html).toContain(title);
    expect(html).not.toContain("95% CI");
    const headers = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(headers).toEqual(["Study", "State", "Fits the question", "Action"]);
    expect(html).toContain("Reports the same patients as the second study.");
    expect(html).toContain("It holds no effect with its interval or counts");
  });

  it("flags an agent's choice with a dot and its one line of why", () => {
    const html = markup();
    expect(html.match(/aria-label="Agent&#x27;s choice"/g)).toHaveLength(2);
    expect(html).toContain("The larger of the paper&#x27;s two rows.");
  });

  it("offers Leave out on a used study and Put back on one left out, and none on a paper not used", () => {
    const html = markup();
    expect(html).toContain('aria-label="Leave out Nadir toxicity after fluorouracil"');
    expect(html).toContain('aria-label="Put back A second report of one cohort"');
    expect(html).not.toContain("Leave out A trial without an effect");
    expect(html).not.toContain("Put back A trial without an effect");
  });

  it("expands a row to its candidate rows, the values as printed, how obtained and the quote", () => {
    const html = markup({ defaultExpanded: ["p1"] });
    expect(html).toContain("Data drawn from Nadir toxicity after fluorouracil");
    expect(html).toContain("Used");
    expect(html).toContain("Not used: Another row stands for its study");
    expect(html).toContain("row p1-1");
    expect(html).toContain("Printed in the paper");
    expect(html).toContain("The odds ratio was 1.8 (95% CI 1.1 to 2.9) among 120 patients.");
    expect(html).toContain("upper");
  });

  it("reads a row's terms in the run's words: a retired id as the entry that replaces it, a field the frame derives as the run computing it, no raw id", () => {
    const colour = {
      name: "colour",
      entries: [{ id: "red", label: "Red" }, { id: "crimson", label: "Crimson" }],
      retired: [{ oldId: "scarlet", reason: "duplicate", replacedBy: "crimson" }],
    };
    const [entity] = [fixture.results[0]!.rows[0]!.entity];
    const field = `${entity}.shade`;
    const run = fixture.runs[0]!;
    const shaded = {
      ...run,
      frames: run.frames.map((frame) => ({
        ...frame,
        entities: frame.entities.map((e) => ({ ...e, fields: [...e.fields, { ...e.fields[0]!, name: field, vocabulary: "colour", mode: "read" }] })),
      })),
    };
    const term = { kind: Value_Kind.Term, text: "", number: "", flag: false, term: { vocabulary: "colour", id: "scarlet", printed: "" }, missing: "" };
    const withShade = new Map(
      [...results].map(([id, result]) => [
        id,
        { ...result, rows: result.rows.map((row) => ({ ...row, cells: [...row.cells, { field, values: [term], evidenceKeys: [], derivations: [] }] })) },
      ]),
    );
    const html = markup({ defaultExpanded: ["p1"], run: shaded, results: withShade, rows: studyRows(spec.comparability, known, withShade), terms: runTerms({ vocabularies: [colour] }) });
    expect(html).toContain("Crimson");
    expect(html).toContain("Derived by a rule");
    expect(html).not.toContain("Read from the paper&#x27;s words");
    expect(html).toContain("shade");
    expect(html).not.toContain("scarlet");
    expect(html).not.toContain(`${entity}.`);
  });

  it("draws a source through the slot where one is given, and plain where it is not", () => {
    const source = vi.fn(({ children }) => <span data-source>{children}</span>);
    const html = markup({ defaultExpanded: ["p1"], source });
    expect(source).toHaveBeenCalledWith(expect.objectContaining({ reference: `p1-0/${EFFECT}` }));
    expect(html).toContain("data-source");
    expect(markup({ defaultExpanded: ["p1"] })).not.toContain("data-source");
  });

  it("draws each arm's events of total under counts, each number through the slot as its arm row's cell", () => {
    const counts = derivedCountsFixture({ mode: "stated" });
    const countsSpec = counts.specs.find((s) => s.id === COUNTS)!;
    const countsResults = new Map(counts.results.map((r) => [r.paperId, r]));
    const source = vi.fn(({ children }) => <span data-source>{children}</span>);
    const html = renderToStaticMarkup(
      <StudiesView
        {...props({
          inclusion: countsSpec.preview!.inclusion,
          rows: studyRows(countsSpec.comparability, { comparability: countsSpec.comparability }, countsResults),
          results: countsResults,
          counts: countsSpec.selection!.counts,
          source,
        })}
      />,
    );
    expect(html).toContain("Exposure");
    expect(html).toContain("Comparator");
    expect(html).toContain('<span data-source="true">12</span> of <span data-source="true">80</span>');
    expect(html).toContain('<span data-source="true">7</span> of <span data-source="true">80</span>');
    const references = source.mock.calls.map(([slot]) => slot.reference);
    expect(references).toEqual(
      expect.arrayContaining([`${armKey("p1", "exposed")}/n_events`, `${armKey("p1", "exposed")}/n_total`, `${armKey("p1", "unexposed")}/n_events`]),
    );
    expect(markup({ counts: countsSpec.selection!.counts, rows: studyRows(countsSpec.comparability, { comparability: countsSpec.comparability }, countsResults), results: countsResults })).toContain("12 of 80");
  });

  it("expands a counts study to both arm rows under their arms", () => {
    const counts = derivedCountsFixture({ mode: "stated" });
    const countsSpec = counts.specs.find((s) => s.id === COUNTS)!;
    const countsResults = new Map(counts.results.map((r) => [r.paperId, r]));
    const html = markup({
      defaultExpanded: ["p1"],
      rows: studyRows(countsSpec.comparability, { comparability: countsSpec.comparability }, countsResults),
      results: countsResults,
      counts: countsSpec.selection!.counts,
    });
    expect(html).toContain("exposure arm");
    expect(html).toContain("comparator arm");
    expect(html).toContain(`row ${armKey("p1", "exposed")}`);
    expect(html).toContain(`row ${armKey("p1", "unexposed")}`);
  });

  it("counts a previewed proposal's rows and papers beside the saved content's, naming the papers it adds, in place of the pooled chip", () => {
    const html = markup({ preview: { now: { rows: 139, papers: 12 }, was: { rows: 118, papers: 11 }, added: ["p1"], dropped: ["p2"] } });
    expect(html).toContain("139 rows from 12 papers");
    expect(html).toContain("was 118 rows from 11 papers");
    expect(html).toContain(`Adds ${TITLES.p1}`);
    expect(html).toContain(`Drops ${TITLES.p2}`);
    expect(html).toMatch(/<p[^>]*data-proposed/);
    expect(html).not.toContain("Can be pooled");
    expect(html).toContain("Not confirmed");
  });

  it("says a previewed proposal changes nothing when it moves no row and no paper", () => {
    const html = markup({ preview: { now: { rows: 118, papers: 11 }, was: { rows: 118, papers: 11 }, added: [], dropped: [] } });
    expect(html).toContain("118 rows from 11 papers, unchanged");
    expect(html).not.toContain("Adds");
  });

  it("holds the count line's loading words until the rows are read", () => {
    expect(markup({ preview: { now: undefined, was: undefined, added: [], dropped: [] } })).toContain("Counting the rows these filters keep.");
  });

  it("shows a previewed proposal's state on its study", () => {
    const rows = studyRows(spec.comparability, known, results, [
      { part: AnalysisSpec_Part.Exclusion, key: "p3", kind: AnalysisSpec_Change_Kind.Removed },
    ]);
    const html = markup({ rows });
    expect(html).toContain("Proposed: put back");
    expect(html).toContain("was left out");
    expect(html.match(/data-proposed/g)).toHaveLength(1);
  });

  it("dots a study the live proposal touches at rest, and not while it shows the proposed state", () => {
    const pending = [{ part: AnalysisSpec_Part.Exclusion, key: "p3", kind: AnalysisSpec_Change_Kind.Removed }];
    expect(markup({ marks: { pending } }).match(/A proposal is pending/g)).toHaveLength(1);
    expect(markup()).not.toContain("A proposal is pending");
    expect(markup({ rows: studyRows(spec.comparability, known, results, pending), marks: { pending } })).not.toContain("A proposal is pending");
  });

  it("dots the folded list once while the live proposal touches any of its studies", () => {
    const pending = [{ part: AnalysisSpec_Part.Exclusion, key: "p3", kind: AnalysisSpec_Change_Kind.Removed }];
    const confirmation = { recorded: "", topicId: "t1", analysisSpecId: SPEC, revision: 4, userId: "u1" };
    expect(markup({ confirmation, folded: true, marks: { pending } }).match(/A proposal is pending/g)).toHaveLength(1);
    expect(markup({ confirmation, folded: true })).not.toContain("A proposal is pending");
  });

  it("flashes the study an Apply wrote", () => {
    const html = markup({ marks: { applied: [{ part: AnalysisSpec_Part.Study, key: "p1", kind: AnalysisSpec_Change_Kind.Changed }] } });
    expect(html.match(/data-applied/g)).toHaveLength(1);
    expect(html).toMatch(/data-applied="">.*Nadir toxicity/);
  });

  it("closes with the confirmation and its agreement, counting the agent's choices", () => {
    const html = markup();
    expect(html).toContain("Confirm 3 studies as inputs");
    expect(html).toContain("You agree these rows stand for each study. 4 agent choices inside.");
  });

  it("once confirmed, reads confirmed with its revision and folds to one line of the used studies' names", () => {
    const html = markup({
      confirmation: { recorded: "", topicId: "t1", analysisSpecId: SPEC, revision: 4, userId: "u1" },
      folded: true,
    });
    expect(html).toContain("confirmed · rev 4");
    expect(html).toContain("var(--wb-confirmed)");
    expect(html).toContain("Nadir toxicity after fluorouracil, Dose-limiting events in a cohort, Registry follow-up");
    expect(html).toContain("Show studies");
    expect(html).not.toContain("Confirm 3 studies");
    expect(html).not.toContain("<table");
  });

  it("puts what follows the confirmation beneath the list", () => {
    expect(markup({ footer: <button type="button">Run</button> })).toContain(">Run</button>");
  });
});

describe("the studies list of a revision the server has not counted", () => {
  const bare = uncountedFixture();
  const unknown = { comparability: spec.comparability, inclusion: undefined };
  const uncounted = (over: Partial<StudiesViewProps> = {}) =>
    markup({
      inclusion: undefined,
      rowsKept: 4,
      rows: studyRows(spec.comparability, unknown, new Map(bare.results.map((r) => [r.paperId, r]))),
      ...over,
    });

  it("counts the rows the filters keep", () => {
    const html = uncounted();
    expect(html).toContain("4 rows match these filters.");
    expect(html).not.toMatch(/the run (picks|decides)/i);
    expect(html).not.toContain("studies found");
    expect(html).not.toContain("Can be pooled");
  });

  it("agrees with its count", () => {
    expect(uncounted({ rowsKept: 1 })).toContain("1 row matches these filters.");
    expect(uncounted({ rowsKept: 0 })).toContain("No row matches these filters. Change them under Your data to keep some.");
  });

  it("says it is counting, or why it cannot", () => {
    expect(uncounted({ rowsKept: undefined })).toContain("Counting the rows these filters keep.");
    expect(uncounted({ rowsKept: undefined, unread: "No run." })).toContain("No run.");
  });

  it("lists the studies the spec names, each with Leave out or Put back, and none the server would drop", () => {
    const html = uncounted();
    expect(html).toContain('aria-label="Leave out Nadir toxicity after fluorouracil"');
    expect(html).toContain('aria-label="Put back A second report of one cohort"');
    expect(html).not.toContain("A trial without an effect");
  });

  it("builds a row for each study the spec names, whatever the filters keep of its rows", () => {
    const rows = studyRows(spec.comparability, unknown, new Map());
    expect(rows.map((row) => [row.paperId, row.state])).toEqual([
      ["p1", "used"],
      ["p2", "used"],
      ["p3", "left out"],
      ["p5", "used"],
    ]);
    const outcomeOf = (paperId: string) =>
      bare.results.find((r) => r.paperId === paperId)?.rows.map((row) => row.cells.find((c) => c.field === "outcome")?.values[0]?.term?.id);
    expect(outcomeOf("p5")).toEqual(["response"]);
  });

  it("marks a study the spec names as in the spec, not used, and a left-out one as left out", () => {
    const html = uncounted();
    expect(html.match(/In the spec/g)).toHaveLength(3);
    expect(html.match(/Left out<\/span>/g)).toHaveLength(1);
    expect(html).not.toContain(">Used<");
    expect(markup()).toContain(">Used<");
  });

  it("names an open study's row as in the spec, not used", () => {
    const html = uncounted({ defaultExpanded: ["p5"] });
    expect(html).toContain("In the spec<span");
    expect(html).not.toContain("Used<span");
  });

  it("asks for the studies to be proposed where the spec names none", () => {
    expect(uncounted({ rows: [] })).toContain(NO_STUDY);
    expect(uncounted({ rows: [] })).not.toMatch(/the run (picks|decides)/i);
    expect(markup({ rows: [] })).toContain("No study is in the selection.");
  });

  it("confirms the rows without a number, and not when none are kept", () => {
    const html = uncounted();
    expect(html).toContain("Confirm these rows as inputs");
    expect(html).toContain("You agree these rows stand for each study. 4 agent choices inside.");
    expect(html).not.toMatch(/Confirm \d/);
    expect(uncounted({ rowsKept: 0 })).toMatch(/<button[^>]*disabled[^>]*>Confirm these rows as inputs/);
  });
});

describe("the studies that no longer fit the question", () => {
  const fits = new Map<string, Fit>([
    ["p1", { fails: ["Outcome is response, and the question keeps toxicity."], unsaid: [], unread: [] }],
    ["p2", { fails: ["region is US, and the question keeps EU."], unsaid: [{ text: "Outcome has no value.", field: "outcome", under: [] }], unread: [] }],
    ["p5", { fails: [], unsaid: [{ text: "Outcome has no value. The same printed words are coded under outcome text, outcome more.", field: "outcome", under: ["outcome text", "outcome more"] }], unread: [] }],
  ]);
  const fitted = (map: ReadonlyMap<string, Fit> = fits) => studyRows(spec.comparability, known, results, undefined, undefined, map);

  it("marks each with the clause it fails, counts them above the list, and removes none", () => {
    const html = markup({ rows: fitted() });
    expect(html).toContain("2 studies don&#x27;t match this question");
    expect(html).toContain("Nothing is removed for you. You can leave them out here, or change the question under Your data.");
    expect(html).not.toContain("will refuse");
    expect(html).toContain("Outcome is response, and the question keeps toxicity.");
    expect(html).toContain("region is US, and the question keeps EU.");
    // Once under the study's name, for a narrow screen, and once in the column of reasons.
    expect(html.match(/Doesn&#x27;t fit/g)).toHaveLength(4);
    expect(html).toContain("flex flex-wrap gap-1 whitespace-nowrap md:hidden");
    expect(fitted().filter((row) => row.state === "used")).toHaveLength(3);
  });

  it("says a study with no value in a field once, with the counts, and that the app cannot tell whether it fits", () => {
    const html = markup({ rows: fitted() });
    expect(html).toContain("The same printed words are coded under outcome text, outcome more.");
    expect(html).toContain("2 of 3 studies have no value in outcome: the same printed words are coded under outcome text for 1 and under outcome more for 1.");
    expect(html).toContain("The app cannot tell whether they fit, so they stay in until you leave them out.");
    expect(html).not.toContain("not counted");
    expect(html).toContain("leave it out, or change the question under Your data");
    expect(html.match(/have no value in/g)).toHaveLength(1);
    expect(html.match(/No value in this field<\/span>/g)).toHaveLength(4);
    expect(html).not.toContain("doesn&#x27;t say");
  });

  it("counts one study with no value as 1 of 3, and says nothing of it among those that no longer fit", () => {
    const html = markup({ rows: fitted(new Map([["p5", fits.get("p5")!]])) });
    expect(html).toContain("1 of 3 studies has no value in outcome");
    expect(html).not.toContain("match this question");
  });

  it("marks a study that was not checked, and one whose field cannot be read, with the reason", () => {
    const html = markup({
      rows: fitted(
        new Map([
          ["p1", { fails: [], unsaid: [], unread: [], unchecked: "The run's rows are loading." }],
          ["p2", { fails: [], unsaid: [], unread: ["Outcome is derived from the paper rather than reported in it, and Values is set to Reported, so the app can't check it."] }],
        ]),
      ),
    });
    expect(html).toContain("Not checked</span>");
    expect(html).toContain("The run&#x27;s rows are loading.");
    expect(html).toContain("Can&#x27;t tell</span>");
    expect(html).toContain("is derived from the paper rather than reported in it");
    expect(html).toContain("2 of these couldn&#x27;t be checked against the question.");
    expect(html).not.toContain("match this question");
  });

  it("offers to leave them out in one step, with every study that no longer fits, and says nothing when every study fits", () => {
    const onLeaveOutAll = vi.fn();
    expect(markup({ rows: fitted(), onLeaveOutAll })).toContain("Leave out these 2");
    expect(markup()).not.toContain("match this question");
    expect(markup()).not.toContain("no value in");
  });
});

describe("the studies and the data the model runs on", () => {
  const counts = derivedCountsFixture({ mode: "stated" });
  const countsSpec = counts.specs.find((s) => s.id === COUNTS)!;
  const countsResults = new Map(counts.results.map((r) => [r.paperId, r]));
  const under = (over: Partial<StudiesViewProps> = {}, from: AnalysisSpec = countsSpec) =>
    markup({
      inclusion: from.preview!.inclusion,
      rows: studyRows(from.comparability, { comparability: from.comparability }, countsResults),
      studies: from.comparability!.studies,
      results: countsResults,
      counts: from.selection!.counts,
      frame: counts.runs[0]!.frames[0],
      ...over,
    });
  const oneRow: AnalysisSpec = {
    ...countsSpec,
    comparability: {
      ...countsSpec.comparability!,
      studies: countsSpec.comparability!.studies.map((study) =>
        study.paperId === "p2" ? { ...study, rowId: armKey("p2", "exposed"), exposedRowId: "", comparatorRowId: "" } : study,
      ),
    },
  };

  it("names the section Studies and data, and offers the two views, the studies by default", () => {
    const html = markup();
    expect(html).toContain(">Studies and data</h2>");
    expect(html).toMatch(/<input[^>]*type="radio"[^>]*checked=""[^>]*>[^]*?Studies<\/span>/);
    expect(html).toContain("Data the model runs on");
    expect(html).toContain("Confirm 3 studies as inputs");
    expect(html).not.toContain('aria-label="Data the model runs on"');
  });

  it("draws in the data view the table alone: a row per study with each arm's events and total and the two row ids", () => {
    const html = under({ view: "data" });
    expect(html).toContain("Data the model runs on");
    expect(html).not.toContain("Confirm");
    expect(html).not.toContain("studies found");
    const headers = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(headers).toEqual(expect.arrayContaining(["Study", "Exposure, n events", "Exposure, n total", "Comparator, n events", "Comparator, n total", "Exposure row", "Comparator row"]));
    expect(html).toContain("12");
    expect(html).toContain("7");
    expect(html).toContain(armKey("p1", "exposed"));
    expect(html).toContain(armKey("p1", "unexposed"));
  });

  it("reads a count the run does not hold as missing, never 0", () => {
    const html = under({ view: "data", results: new Map([...countsResults].filter(([id]) => id !== "p2")) });
    expect(html).toContain("missing");
    expect(html).not.toMatch(/>0</);
  });

  it("says a one-row study has no arm counts, in both views", () => {
    const rows = studyRows(oneRow.comparability, { comparability: oneRow.comparability }, countsResults);
    expect(under({}, oneRow).match(/One row, no arm counts/g)).toHaveLength(2);
    expect(markup({ view: "data", rows, studies: oneRow.comparability!.studies, results: countsResults, counts: oneRow.selection!.counts, frame: counts.runs[0]!.frames[0] }).match(/One row, no arm counts/g)).toHaveLength(4);
  });

  it("reads a cell the arm row leaves empty as missing, not a dash", () => {
    const bare = new Map([...countsResults].map(([id, result]) => [id, { ...result, rows: result.rows.map((row) => ({ ...row, cells: row.cells.filter((c) => c.field !== "n_events") })) }]));
    const html = under({ results: bare, rows: studyRows(countsSpec.comparability, { comparability: countsSpec.comparability }, bare) });
    expect(html.match(/>missing</g)).toHaveLength(8);
  });

  it("names the two fields each arm reads, in the member's words", () => {
    const html = under();
    expect(html).toContain("Exposure: n events of n total");
    expect(html).toContain("Comparator: n events of n total");
  });

  it("marks a derived count as derived, and a reported one not", () => {
    const derived = derivedCountsFixture({ mode: "computed" });
    const html = under({ frame: derived.runs[0]!.frames[0] });
    expect(html).toContain("Exposure: n events · derived of n total");
    expect(html).not.toContain("n total · derived");
    expect(under()).not.toContain("derived of");
  });

  it("says why no number is shown while Counts is unset, and links to Counts, naming no field", () => {
    const onGoToCounts = vi.fn();
    const html = markup({ onGoToCounts });
    expect(html).toContain("No numbers are shown because");
    expect(html).toMatch(/<button[^>]*>Counts<\/button>\s*is not set\. Choose the fields under Counts\./);
    expect(under()).not.toContain("No numbers are shown");
    expect(markup({ view: "data" })).toContain("No numbers are shown because");
  });
});
