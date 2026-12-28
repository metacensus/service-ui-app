import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSelection, type AnalysisSpec } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TOPIC } from "../fake/fixtures";
import { titled } from "../fake/paperLink";
import { contentOf } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { StudiesView } from "../studies/Studies";
import { studyRows } from "../studies/model";
import { BRANCH_COUNTS_SPEC, BRANCH_FIELDS, BRANCH_OTHER_FIELDS, BRANCH_SPEC, branchFixture, branchKey, type BranchNames } from "./branchFixtures";
import { FilterPanel } from "./FilterPanel";
import {
  UNREAD_REASON,
  UNREAD_TITLE,
  dataOf,
  fitOf,
  groupsOf,
  keepsText,
  fieldName,
  readableBy,
  selectionKeeps,
  takenBy,
  unreadOf,
  unreadText,
  type RunData,
  type Slot,
} from "./model";

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));
vi.mock("./PapersLine", () => ({ PapersLine: () => null }));
vi.mock("@/features/papers", async (importOriginal) =>
  (await import("../fake/paperLink")).withPaperLink(await importOriginal<typeof import("@/features/papers")>(), (id) => id),
);

import { atRest } from "./partsFixtures";
import YourData from "./YourData";

const filter = (field: string, values: string[], operator = AnalysisFilter_Operator.In): AnalysisFilter => ({ field, operator, values, acts: [] });

/** Text as `renderToStaticMarkup` writes it. */
const escaped = (text: string) => text.replaceAll("'", "&#x27;");

const NAMES = [
  ["the role-named fields", BRANCH_FIELDS],
  ["the other-named fields", BRANCH_OTHER_FIELDS],
] as const;

describe.each(NAMES)("a field the analysis cannot read, over %s", (_, names: BranchNames) => {
  const fixture = branchFixture(names);
  const data: RunData = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
  const specOf = (id: string): AnalysisSpec => fixture.specs.find((s) => s.id === id)!;
  const counted = specOf(BRANCH_COUNTS_SPEC);
  const plain = specOf(BRANCH_SPEC);
  const withFilters = (selection: AnalysisSelection, filters: AnalysisFilter[]): AnalysisSelection => ({ ...selection, filters });
  const region = filter(names.region, ["EU"]);

  it("under counts, reads the arm's own field and the ones above it, and not the sibling's", () => {
    for (const field of [names.events, names.total, names.outcome, names.setting, names.design])
      expect(unreadOf(data, withFilters(counted.selection!, [filter(field, ["x"])]))).toEqual(new Set());
    expect(unreadOf(data, withFilters(counted.selection!, [region]))).toEqual(new Set([names.region]));
  });

  it("without counts, reads a field beside the outcome's entity as unread, and the outcome is not", () => {
    expect(unreadOf(data, plain.selection)).toEqual(new Set([names.region]));
    expect(unreadOf(data, withFilters(plain.selection!, []))).toEqual(new Set());
  });

  it("without counts, reads each filter after an unread one as if the unread one were absent", () => {
    const selection = withFilters(plain.selection!, [region, filter(names.setting, ["inpatient"])]);
    expect(unreadOf(data, selection)).toEqual(new Set([names.region]));
  });

  it("without counts, lets the first clause place the question, so an outcome on the sibling marks the clauses beside it", () => {
    const selection = { ...plain.selection!, outcome: filter(names.region, ["EU"]), filters: [] };
    expect(unreadOf(data, selection)).toEqual(new Set([names.exposure, names.comparator]));
  });

  it("reads a field the schema lacks neither as unread nor as narrowing", () => {
    const selection = withFilters(counted.selection!, [filter("not_in_the_schema", ["x"])]);
    expect(unreadOf(data, selection)).toEqual(new Set());
  });

  it("offers every field but the sibling's beside the saved clauses, and the outcome's own with an unread filter held", () => {
    const add: Slot = { kind: "add" };
    const reads = readableBy(data, counted.selection, add);
    expect([names.design, names.setting, names.outcome, names.region].map(reads)).toEqual([true, true, true, false]);
    const outcomeSlot: Slot = { kind: "clause", clause: "outcome" };
    expect(readableBy(data, counted.selection, outcomeSlot)(names.outcome)).toBe(true);
    expect(readableBy(data, counted.selection, { kind: "filter", field: names.region })(names.region)).toBe(false);
  });

  it("lists a refused field only in a last group with its reason, and none when every field is readable", () => {
    const open = withFilters(counted.selection!, []);
    const taken = takenBy(open, { kind: "add" });
    const groups = groupsOf(data.fields, taken, readableBy(data, open, { kind: "add" }));
    expect(groups.at(-1)).toMatchObject({ title: UNREAD_TITLE, reason: UNREAD_REASON });
    expect(groups.at(-1)!.fields.map((f) => f.name)).toEqual([names.region]);
    expect(groups.slice(0, -1).flatMap((g) => g.fields.map((f) => f.name))).not.toContain(names.region);
    expect(groupsOf(data.fields, taken).some((g) => g.title === UNREAD_TITLE)).toBe(false);
  });

  it("counts an In on the unread field as keeping no row, and an is not as keeping what the rest keep", () => {
    const arms = data.rows.filter((row) => row.entity === "arm").length;
    expect(selectionKeeps(data, counted.selection)).toEqual({ rows: 0, ofRows: arms, papers: [], ofPapers: 3 });
    const without = selectionKeeps(data, withFilters(counted.selection!, []));
    expect(without.rows).toBe(arms);
    expect(selectionKeeps(data, withFilters(counted.selection!, [filter(names.region, ["EU"], AnalysisFilter_Operator.NotIn)]))).toEqual(without);
    expect(selectionKeeps(data, plain.selection)).toMatchObject({ rows: 0, ofRows: arms });
  });

  it("marks no study of an arm row for the unread filter, and still one whose row does not reach a readable field", () => {
    for (const spec of [counted, plain]) {
      for (const fit of fitOf(data, spec.selection, spec.comparability).values()) expect(fit.unread).toEqual([]);
    }
    const strayed = {
      ...counted.comparability!,
      studies: counted.comparability!.studies.map((study) =>
        study.paperId === "p1" ? { ...study, comparatorRowId: branchKey("p1", "site") } : study,
      ),
    };
    const fits = fitOf(data, counted.selection, strayed);
    expect(fits.get("p1")!.unread.join(" ")).toContain(`This study has no ${fieldName(undefined, names.outcome)} field`);
    expect(fits.get("p2")!.unread).toEqual([]);
  });

  it("says why in the panel, listing the field as text and not as a button", () => {
    const panel = (slot: Slot, selection = counted.selection) => renderToStaticMarkup(<FilterPanel data={data} selection={selection} slot={slot} title="Add filter" includeDerived={false} {...atRest(selection, slot)} />);
    const add = panel({ kind: "add" }, withFilters(counted.selection!, []));
    expect(add).toContain(escaped(UNREAD_TITLE));
    expect(add).toContain(escaped(UNREAD_REASON));
    const buttons = [...add.matchAll(/<button[^>]*>.*?<\/button>/g)].map((m) => m[0]);
    expect(buttons.some((b) => b.includes(`>${fieldName(undefined, names.region)}<`))).toBe(false);
    expect(add).toContain(`>${fieldName(undefined, names.region)}</li>`);

    const saved = panel({ kind: "filter", field: names.region });
    expect(saved).toContain(escaped(unreadText(region, false)));
    expect(saved).not.toContain("<table");
    expect(saved).toContain(`${keepsText(selectionKeeps(data, counted.selection))}<span`);
  });

  it("marks the unread filter's chip, and no other", () => {
    useRunData.mockReturnValue({ data, error: null });
    const handle: SpecHandle = {
      view: { content: contentOf(counted) },
      latest: counted,
      content: contentOf(counted),
      write: vi.fn(),
      preview: () => {},
      saving: false,
      notice: undefined,
      isPending: false,
      error: null,
      refetch: () => {},
    };
    const markup = renderToStaticMarkup(
      <ToastProvider>
        <YourData topicId={TOPIC} view={handle.view!} spec={handle} chat={{ fill: () => {}, explain: () => {} }} />
      </ToastProvider>,
    );
    expect(markup.match(/Can&#x27;t be read with this question/g)).toHaveLength(1);
    expect(markup.indexOf("Can&#x27;t be read with this question")).toBeGreaterThan(markup.indexOf(`>${fieldName(undefined, names.region)}<`));
  });

  it("reads no study as Can't tell for it in the Studies list", () => {
    for (const spec of [counted, plain]) {
      const results = new Map(fixture.results.map((r) => [r.paperId, r]));
      const rows = studyRows(spec.comparability, { comparability: spec.comparability, inclusion: spec.preview?.inclusion }, results, undefined, undefined, fitOf(data, spec.selection, spec.comparability));
      const markup = renderToStaticMarkup(
        <StudiesView
          view="studies"
          onViewChange={vi.fn()}
          studies={spec.comparability!.studies}
          onGoToCounts={vi.fn()}
          inclusion={spec.preview!.inclusion!}
          notPoolable={[]}
          confirmation={undefined}
          rows={rows}
          choices={4}
          topicId={TOPIC}
          name={titled({})}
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
        />,
      );
      expect(markup).not.toContain("Can&#x27;t tell");
    }
  });
});

describe("unreadText", () => {
  const f = filter("x", ["a"]);
  it("says what the field keeps or drops, and what to do", () => {
    expect(unreadText(f, true)).toBe(
      "The analysis can't read this field with this question: it sits on rows beside those it reads, so it keeps no row by it. Choose another field.",
    );
    expect(unreadText({ ...f, operator: AnalysisFilter_Operator.NotIn }, false)).toBe(
      "The analysis can't read this field with this question: it sits on rows beside those it reads, so it drops no row by it. Choose another field or remove the filter.",
    );
  });
  it("words an unset operator as it words not-in", () => {
    expect(unreadText({ ...f, operator: AnalysisFilter_Operator.Unspecified }, false)).toBe(unreadText({ ...f, operator: AnalysisFilter_Operator.NotIn }, false));
  });
});
