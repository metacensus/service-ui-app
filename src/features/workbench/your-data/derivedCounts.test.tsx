import { AnalysisFilter_Operator, type AnalysisComparability, type AnalysisFilter } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { titled } from "../fake/paperLink";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { studyRows } from "../studies/model";
import { StudiesView, type StudiesViewProps } from "../studies/Studies";
import { COUNT_TITLES, SPEC, derivedCountsFixture } from "./derivedFixtures";
import { checkCounts, derivedChange, derivedReason, dataOf, keeps, leftOutByCounts, readingOf, refusedStudies, type Counts, type RunData } from "./model";

const tally = ({ rows, ofRows, papers, ofPapers }: Counts) => ({ rows, ofRows, papers: papers.length, ofPapers });

type Setup = Parameters<typeof derivedCountsFixture>[0];

/** The spec's studies, each left out by the member. */
const leftOutEach = (comparability: AnalysisComparability): AnalysisComparability => ({
  ...comparability,
  exclusions: comparability.studies.map((study) => ({ paperId: study.paperId, why: "Left out.", acts: [] })),
});

/** The spec naming no study. */
const namingNone = (comparability: AnalysisComparability): AnalysisComparability => ({ ...comparability, studies: [], exclusions: [] });

const setup = (options?: Setup) => {
  const fixture = derivedCountsFixture(options);
  const spec = fixture.specs.filter((s) => s.id === SPEC).at(-1)!;
  const data = dataOf(fixture.runs[0]!, "s001", [], fixture.results);
  return { fixture, spec, data, selection: spec.selection!, reading: readingOf(data, spec.selection), studies: spec.comparability!.studies };
};

vi.mock("@/features/papers", async (importOriginal) =>
  (await import("../fake/paperLink")).withPaperLink(await importOriginal<typeof import("@/features/papers")>(), (id) => COUNT_TITLES[id as keyof typeof COUNT_TITLES] ?? id),
);

describe("the rows a selection with counts reads", () => {
  it("keeps a row when the outcome and either arm keep it, though the arms share a field", () => {
    const { data, reading, selection } = setup({ mode: "stated" });
    expect(reading.arms.map((arm) => arm.field)).toEqual(["arm", "arm"]);
    expect(tally(keeps(data, reading, false, selection.counts))).toEqual({ rows: 6, ofRows: 8, papers: 3, ofPapers: 4 });
    // Every clause as a filter, as a selection without counts reads, keeps no row of a shared field.
    expect(keeps(data, [selection.outcome!, selection.exposure!, selection.comparator!])).toMatchObject({ rows: 0 });
  });

  it("keeps the rows of one arm when only that arm is read", () => {
    const { data, reading, selection } = setup({ mode: "stated" });
    const only = { ...reading, arms: [reading.arms[0]!] };
    expect(keeps(data, only, false, selection.counts)).toMatchObject({ rows: 3, ofRows: 8 });
  });
});

describe("a count the run derived, under reported values", () => {
  it("leaves out every row and study of the arms' entity, and names the count", () => {
    const { data, reading, selection } = setup();
    expect(tally(keeps(data, reading, false, selection.counts))).toEqual({ rows: 0, ofRows: 8, papers: 0, ofPapers: 4 });
    const derived = leftOutByCounts(data, reading, false, selection.counts);
    expect(derivedReason(derived)).toBe('the events count (n_events) is derived from the paper rather than reported in it, and Values is set to "Reported".');
    expect(derivedChange).toBe('Under Your data, set Values to "Reported and derived" or choose other Counts.');
  });

  it("names both counts when the run derived both, and holds when the frame sets `computed`", () => {
    const { fixture, reading, selection } = setup();
    const frame = fixture.runs[0]!.frames[0]!;
    const [arm, ...others] = frame.entities;
    const computed = { expression: "", inputs: [] } as never;
    const run = {
      ...fixture.runs[0]!,
      frames: [{ ...frame, entities: [{ ...arm!, fields: arm!.fields.map((f) => (f.name.startsWith("n_") ? { ...f, mode: "stated", computed } : f)) }, ...others] }],
    };
    const data = dataOf(run, "s001", [], fixture.results);
    expect(derivedReason(leftOutByCounts(data, reading, false, selection.counts))).toBe(
      'the events count (n_events) and the total count (n_total) are derived from the paper rather than reported in it, and Values is set to "Reported".',
    );
  });

  it("changes nothing with derived values included, with no counts set, or with no derived count", () => {
    const { data, reading, selection } = setup();
    const plain = { rows: 6, ofRows: 8, papers: 3, ofPapers: 4 };
    expect(tally(keeps(data, reading, true, selection.counts))).toEqual(plain);
    expect(keeps(data, reading, false, undefined)).toMatchObject({ rows: 6 });
    expect(leftOutByCounts(data, reading, true, selection.counts)).toEqual([]);
    expect(leftOutByCounts(data, reading, false, undefined)).toEqual([]);
    const stated = setup({ mode: "stated" });
    expect(tally(keeps(stated.data, stated.reading, false, stated.selection.counts))).toEqual(plain);
  });

  it("leaves out a value the run read from the paper, as it does a calculated one, and keeps it with derived values included", () => {
    const { data, reading, selection } = setup({ mode: "read", evidence: ["q1"] });
    expect(tally(keeps(data, reading, false, selection.counts))).toEqual({ rows: 0, ofRows: 8, papers: 0, ofPapers: 4 });
    expect(derivedReason(leftOutByCounts(data, reading, false, selection.counts))).toContain("n_events");
    expect(tally(keeps(data, reading, true, selection.counts))).toEqual({ rows: 6, ofRows: 8, papers: 3, ofPapers: 4 });
  });

  it("keeps a value stated, free or with no mode, whether or not its cells cite a passage", () => {
    for (const mode of ["stated", "free", ""])
      for (const evidence of [[], ["q1"]]) {
        const { data, reading, selection } = setup({ mode, evidence });
        expect(data.rows).toHaveLength(8);
        expect(keeps(data, reading, false, selection.counts)).toEqual(keeps(data, reading, true, selection.counts));
        expect(tally(keeps(data, reading, false, selection.counts))).toEqual({ rows: 6, ofRows: 8, papers: 3, ofPapers: 4 });
        expect(leftOutByCounts(data, reading, false, selection.counts)).toEqual([]);
      }
  });
});

describe("where the counts sit", () => {
  const row = (entity: string, key: string, parentKey: string, paperId: string, cells: Record<string, string[]>) => ({ entity, key, parentKey, paperId, cells });
  const field = (name: string, entity: string, derived: boolean, vocabulary = "") => ({ name, type: vocabulary ? "string" : "integer", entity, description: "", required: false, derived, vocabulary });
  const data = (countsEntity: string): RunData => ({
    parents: { finding: "", arm: "finding", site: "" },
    fields: [field("outcome", "finding", false, "o"), field("n_events", countsEntity, true), field("n_total", countsEntity, false)],
    countFields: [],
    rows: [
      row("finding", "f1", "", "p1", { outcome: ["tox"] }),
      row("arm", "a1", "f1", "p1", {}),
      row("arm", "a2", "f1", "p1", {}),
      row("finding", "f2", "", "p2", { outcome: ["tox"] }),
      row("arm", "a3", "f2", "p2", {}),
      row("site", "s1", "", "p2", {}),
    ],
    vocabularies: {},
    terms: runTerms({ vocabularies: [] }),
  });
  const counts = { events: "n_events", total: "n_total" };
  const filters: AnalysisFilter[] = [{ field: "outcome", operator: AnalysisFilter_Operator.In, values: ["tox"], acts: [] }];

  it("leaves out the rows of a parent entity whose children hold the derived count", () => {
    expect(tally(keeps(data("arm"), filters, false, counts))).toEqual({ rows: 0, ofRows: 2, papers: 0, ofPapers: 2 });
    expect(tally(keeps(data("arm"), filters, true, counts))).toEqual({ rows: 2, ofRows: 2, papers: 2, ofPapers: 2 });
    expect(derivedReason(leftOutByCounts(data("arm"), { filters, arms: [], unread: new Set<string>() }, false, counts))).toContain("n_events");
  });

  it("leaves out the rows of the entity that holds it, and applies none where the rows and the count are unrelated", () => {
    expect(keeps(data("finding"), filters, false, counts).rows).toBe(0);
    expect(keeps(data("site"), filters, false, counts).rows).toBe(2);
  });
});

describe("the spec's studies under a derived count", () => {
  it("refuses each study by its arm rows, whatever the filters keep of it", () => {
    const { data, selection, studies } = setup();
    const { papers, derived } = refusedStudies(data, studies, false, selection.counts);
    // p5's rows hold the outcome the filters drop, and p3 is left out by the member: the worker reads both by their arm rows.
    expect(papers).toEqual(["p1", "p2", "p3", "p5"]);
    expect(derived.map((c) => c.field)).toEqual(["n_events"]);
    expect(studies.every((study) => study.rowId === "" && study.exposedRowId && study.comparatorRowId)).toBe(true);
    expect(refusedStudies(data, studies, true, selection.counts)).toEqual({ derived: [], papers: [] });
  });

  it("spares a study whose arm rows sit where no derived count is held", () => {
    const { data, selection, studies } = setup({ cohort: true });
    expect(studies.map((study) => study.paperId)).toContain("p6");
    expect(refusedStudies(data, studies, false, selection.counts).papers).toEqual(["p1", "p2", "p3", "p5"]);
  });

  it("says every study is left out when the spec's standing studies are all refused, and not when one stays", () => {
    const every = setup();
    const all = checkCounts(every.data, every.selection, every.spec.comparability);
    expect(all.every).toBe(true);
    expect([...all.refused.keys()]).toEqual(["p1", "p2", "p3", "p5"]);
    expect(all.refused.get("p1")).toBe('The events count (n_events) is derived from the paper rather than reported in it, and Values is set to "Reported".');
    const some = setup({ cohort: true });
    expect(checkCounts(some.data, some.selection, some.spec.comparability)).toMatchObject({ every: false, derived: [{ field: "n_events" }] });
    expect(checkCounts(every.data, { ...every.selection, includeDerived: true }, every.spec.comparability)).toMatchObject({ every: false, derived: [] });
  });

  it("reads the run's rows when the spec names no study", () => {
    const { data, selection, spec } = setup();
    const none = namingNone(spec.comparability!);
    expect(checkCounts(data, selection, none)).toMatchObject({ every: true, byRows: true, rowsKept: 0 });
    expect(checkCounts(data, { ...selection, includeDerived: true }, none)).toMatchObject({ every: false, byRows: true, rowsKept: 6 });
    expect(checkCounts(data, selection, spec.comparability)).toMatchObject({ byRows: false });
  });

  it("reads the run's rows, and names the derived count, when the member left out every study the spec names", () => {
    const { data, selection, spec } = setup();
    const checked = checkCounts(data, selection, leftOutEach(spec.comparability!));
    expect(checked).toMatchObject({ every: true, byRows: true, rowsKept: 0, derived: [{ field: "n_events" }] });
    expect(checkCounts(data, { ...selection, includeDerived: true }, leftOutEach(spec.comparability!))).toMatchObject({ every: false, derived: [] });
  });
});

describe("the studies list under a derived count", () => {
  const view = (
    options: Setup,
    over: Partial<StudiesViewProps> = {},
    mutate?: (checked: ReturnType<typeof checkCounts>) => void,
    reshape: (comparability: AnalysisComparability) => AnalysisComparability = (comparability) => comparability,
  ) => {
    const { fixture, spec: held, data, selection } = setup(options);
    const spec = { ...held, comparability: reshape(held.comparability!) };
    const checked = checkCounts(data, selection, spec.comparability);
    mutate?.(checked);
    const results = new Map(fixture.results.map((r) => [r.paperId, r]));
    const known = { comparability: spec.comparability, inclusion: spec.preview?.inclusion };
    return renderToStaticMarkup(
      <StudiesView
        view="studies"
        onViewChange={vi.fn()}
        studies={spec.comparability!.studies}
        onGoToCounts={vi.fn()}
        inclusion={spec.preview!.inclusion!}
        notPoolable={[]}
        confirmation={undefined}
        rows={studyRows(spec.comparability, known, results, undefined, checked.refused)}
        choices={0}
        topicId="t1"
        name={titled(COUNT_TITLES)}
        run={fixture.runs[0]}
        terms={data.terms}
        results={results}
        folded={false}
        onReopen={vi.fn()}
        onLeaveOut={vi.fn()}
        onLeaveOutAll={vi.fn()}
        onPutBack={vi.fn()}
        onConfirm={vi.fn()}
        busy={false}
        derived={checked.derived}
        every={checked.every}
        byRows={checked.byRows}
        {...over}
      />,
    );
  };

  it("shows a study the spec holds as left out, with the reason, and offers neither Leave out nor Put back for it", () => {
    const html = view({});
    for (const title of [COUNT_TITLES.p1, COUNT_TITLES.p2, COUNT_TITLES.p5]) {
      expect(html).not.toContain(`aria-label="Leave out ${title}"`);
      expect(html).not.toContain(`aria-label="Put back ${title}"`);
    }
    expect(html).toContain("The events count (n_events) is derived from the paper rather than reported in it");
    // The member's own exclusion keeps its reason and its Put back.
    expect(html).toContain(`aria-label="Put back ${COUNT_TITLES.p3}"`);
    expect(html).toContain("Reports the same patients as the second study.");
  });

  it("tells the member, before running, that the analysis refuses the studies and what to change", () => {
    const html = view({});
    expect(html).toContain("Every study is left out");
    expect(html).toContain("The analysis refuses them, so it would fail.");
    expect(html).toContain("set Values to &quot;Reported and derived&quot; or choose other Counts.");
  });

  it("counts the studies left out where others stay, and says it in the singular for one", () => {
    expect(view({ cohort: true })).toContain("3 studies the spec holds are left out");
    const one = view({}, { every: true }, (checked) => {
      for (const paperId of ["p2", "p3", "p5"]) checked.refused.delete(paperId);
    });
    expect(one).toContain("The study is left out");
    expect(one).toContain("The analysis refuses it, so it would fail.");
    expect(one).not.toContain("Every study");
  });

  it("says every study is left out, and why, in place of an unexplained zero", () => {
    const html = view({}, { inclusion: undefined, rowsKept: 0 });
    expect(html).toContain("Every study is left out by its count.");
    expect(html).not.toContain("No row matches these filters");
    expect(view({}, { inclusion: undefined, rowsKept: 0, every: false })).toContain("No row matches these filters");
  });

  it("names the derived count, and says the analysis would refuse any study picked from the rows, when no study the spec names stands", () => {
    for (const reshape of [leftOutEach, namingNone]) {
      const html = view({}, { inclusion: undefined, rowsKept: 0 }, undefined, reshape);
      expect(html).toContain("Every row these filters match is left out by its count.");
      expect(html).toContain("Every row these filters match is left out: the events count (n_events) is derived from the paper");
      expect(html).toContain("The analysis would refuse any study picked from these rows.");
      expect(html).not.toContain("No row matches these filters");
      expect(html).not.toContain("The analysis refuses them");
    }
  });

  it("says nothing of a refused study when the studies are read by the run's rows and some rows stay", () => {
    const html = view({}, { inclusion: undefined, rowsKept: 5, every: false }, undefined, leftOutEach);
    expect(html).not.toContain("so it would fail");
    expect(html).not.toContain("The analysis refuses");
  });

  it("says the counts could not be checked, with a server preview and without", () => {
    const unchecked = "The selection's counts could not be checked against these studies: the run's rows could not be read.";
    expect(view({ includeDerived: true }, { unchecked })).toContain("could not be checked against these studies");
    expect(view({ includeDerived: true }, { unchecked, inclusion: undefined, rowsKept: undefined, unread: "No run." })).toContain("could not be checked against these studies");
  });

  it("says nothing with derived values included", () => {
    const html = view({ includeDerived: true });
    expect(html).not.toContain("derived from the paper");
    expect(html).not.toContain("so it would fail");
  });
});
