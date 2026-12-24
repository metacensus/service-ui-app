import { AnalysisFilter_Operator, AnalysisSpec_Change_Kind, AnalysisSpec_Part, UnsignedClient, type AnalysisSelection, type AnalysisSpec } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createFake } from "../fake/fake";
import { TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { contentOf, draftFor } from "../spec/model";
import { SpecStore } from "../spec/store";
import type { SpecHandle } from "../spec/useSpec";
import { FilterPanel } from "./FilterPanel";
import { CountsPicker, countsText } from "./CountsPicker";
import { COUNT_TITLES, SPEC } from "./computedFixtures";
import { countsFixture } from "./countsFixtures";
import { yourDataFixture } from "./fixtures";
import { LabelledValue } from "./LabelledValue";
import { dataOf, type RunData, type Slot } from "./model";

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));
vi.mock("@/features/papers", async (importOriginal) =>
  (await import("../fake/paperLink")).withPaperLink(await importOriginal<typeof import("@/features/papers")>(), (id) => COUNT_TITLES[id as keyof typeof COUNT_TITLES] ?? id),
);

import YourData from "./YourData";

const fixture = yourDataFixture();
let data: RunData;
let latest: AnalysisSpec;
beforeAll(() => {
  data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
  latest = fixture.specs.filter((s) => s.id === "as2").at(-1)!;
});

const chat = { fill: () => {}, explain: () => {} };

const handleOf = (spec: AnalysisSpec, write = vi.fn()): SpecHandle => ({
  view: { content: contentOf(spec), revision: spec.revision },
  latest: spec,
  content: contentOf(spec),
  write,
  preview: () => {},
  saving: false,
  notice: undefined,
  isPending: false,
  error: null,
  refetch: () => {},
});

describe("Your data", () => {
  it("names each control above its value", () => {
    useRunData.mockReturnValue({ data, error: null });
    const spec = handleOf(latest);
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toContain("Your data");
    expect(markup).not.toContain("Filters you set");
    for (const [name, value] of [["Outcome", "toxicity"], ["Exposure", "variant"], ["Comparator", "wild type"], ["Measure", "Odds ratio"], ["Values", "Reported"]])
      expect(markup).toMatch(new RegExp(`${name}</span><span[^>]*><span[^>]*>${value}</span>`));
    expect(markup).toContain("Add filter");
    expect(markup).not.toContain("data-proposed");
  });

  /** The markup of each `role="group"`, keyed by the name its heading gives it. */
  const groupsOf = (markup: string) => {
    const parts = markup.split('role="group"').slice(1);
    return Object.fromEntries(
      parts.map((part) => {
        const labelled = /aria-labelledby="([^"]+)"/.exec(part)![1]!;
        const name = new RegExp(`id="${labelled.replace(/:/g, "\\:")}"[^>]*>([^<]*)<`).exec(part)![1]!;
        return [name, part];
      }),
    );
  };
  const render = (spec: SpecHandle) => renderToStaticMarkup(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);

  it("draws the question, the filters and the reading as three groups, each chip in one", () => {
    useRunData.mockReturnValue({ data, error: null });
    const markup = render(handleOf(latest));
    const groups = groupsOf(markup);
    expect(Object.keys(groups)).toEqual(["The question", "Filters", "Reading"]);
    const chips = (part: string) => [...part.matchAll(/([A-Za-z ]+)<\/span><span[^>]*><span/g)].map((m) => m[1]);
    expect(chips(groups["The question"]!)).toEqual(["Outcome", "Exposure", "Comparator", "Measure"]);
    expect(chips(groups["Reading"]!)).toEqual(["Counts", "Values"]);
    expect(groups["Filters"]).toContain("Add filter");
    expect(groups["Filters"]).not.toContain("No filters");
    expect(groups["Reading"]).toContain('id="wb-counts"');
  });

  it("says whether the question is ready, from the rule that holds a draft back", () => {
    useRunData.mockReturnValue({ data, error: null });
    expect(render(handleOf(latest))).toContain("ready");
    expect(render(handleOf(latest))).not.toContain("all four needed to run");
    const draft = { ...handleOf(latest), view: { content: draftFor("run-1", "s001") } };
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={draft.view} spec={draft} chat={chat} />);
    expect(markup).toContain("all four needed to run");
    expect(markup).toContain("optional");
  });

  it("says No filters where there are none and the data set is not read", () => {
    useRunData.mockReturnValue({ data: undefined, error: null });
    const bare = handleOf({ ...latest, selection: { ...latest.selection!, filters: [] } });
    expect(groupsOf(render(bare))["Filters"]).toContain("No filters");
  });

  it("shows a data set that has not loaded by the ids the spec holds, with no Add filter", () => {
    useRunData.mockReturnValue({ data: undefined, error: null });
    const spec = handleOf(latest);
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toContain("toxicity");
    expect(markup).not.toContain("Add filter");
  });

  it("shows a clause not yet set as Not set, and says when the data set could not be read", () => {
    const draft = { ...handleOf(latest), view: { content: draftFor("run-1", "s001") } };
    useRunData.mockReturnValue({ data, error: null });
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={draft.view} spec={draft} chat={chat} />);
    expect(markup.match(/Not set/g)).toHaveLength(5);
    useRunData.mockReturnValue({ data: undefined, error: new Error("down") });
    expect(renderToStaticMarkup(<YourData topicId={TOPIC} view={draft.view} spec={draft} chat={chat} />)).toContain(
      "values could not be read",
    );
  });

  it("shows the counts as Not set until a selection holds them", () => {
    useRunData.mockReturnValue({ data, error: null });
    const spec = handleOf(latest);
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toMatch(/Counts<\/span><span[^>]*><span[^>]*>Not set/);
  });

  it("shows a control a proposal changes in its proposed state, with what it was beneath", async () => {
    useRunData.mockReturnValue({ data, error: null });
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake({ fixture })) });
    const store = new SpecStore(api, TOPIC);
    store.read({ spec: latest });
    store.preview({ selection: { includeDerived: true } });
    const spec = { ...handleOf(latest), view: store.view() };
    const proposed = [{ part: AnalysisSpec_Part.Derived, key: "", kind: AnalysisSpec_Change_Kind.Changed }];
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} proposed={proposed} />);
    expect(markup).toMatch(/data-proposed[^>]*>.*Reported and derived/);
    expect(markup).toContain("was Reported");
    expect(markup.match(/data-proposed/g)).toHaveLength(1);
    expect(groupsOf(markup)["Reading"]).toContain("data-proposed");
  });
});

describe("a labelled value", () => {
  it("marks a pending proposal with a dot at rest, and not once it shows the proposed state", () => {
    const at = (props: Partial<Parameters<typeof LabelledValue>[0]>) =>
      renderToStaticMarkup(<LabelledValue label="Outcome" value="toxicity" {...props}>x</LabelledValue>);
    expect(at({ pending: true })).toContain("A proposal is pending");
    expect(at({})).not.toContain("A proposal is pending");
    expect(at({ pending: true, proposed: { was: "response" } })).not.toContain("A proposal is pending");
  });
});

const panel = (slot: Slot, selection: AnalysisSelection | undefined = latest.selection, title = "Outcome") =>
  renderToStaticMarkup(
    <FilterPanel data={data} selection={selection} slot={slot} title={title} includeDerived={false} onCommit={() => {}} close={() => {}} />,
  );
const bare = () => ({ ...latest.selection!, outcome: undefined, exposure: undefined, comparator: undefined });
const clause = (name: "outcome" | "exposure" | "comparator"): Slot => ({ kind: "clause", clause: name });

describe("the filter panel", () => {
  it("searches fields or values, and lists the fields each with its name, fill and top values", () => {
    const markup = panel({ kind: "add" }, bare(), "Add filter");
    expect(markup).toContain('aria-label="Field or value"');
    expect(markup).toContain("Usual fields");
    expect(markup).toContain("100% of rows");
    expect(markup).toContain("13% of rows");
    expect(markup).toContain("toxicity 4 · response 4");
    expect(markup).toContain("inpatient 5 · outpatient 3");
    expect(markup).not.toContain("Where the patient was treated.");
    expect(markup).toContain("Pick a field to see its values.");
  });

  it("opens on a set clause's field, with its values in a table of rows and papers", () => {
    const markup = panel(clause("outcome"));
    expect(markup).toContain('aria-label="outcome values"');
    expect(markup).toMatch(/<th[^>]*>Value<\/th><th[^>]*>Rows<\/th><th[^>]*>Papers<\/th>/);
    expect(markup).toContain("What happened to the patient.");
    expect(markup).toMatch(/<span>toxicity<\/span><\/label><\/td><td[^>]*>4<\/td><td[^>]*>3<\/td>/);
    expect(markup).toMatch(/<span>survival<\/span><\/label><\/td><td[^>]*>0<\/td><td[^>]*>0<\/td>/);
    expect(markup).toMatch(/<input[^>]*checked=""[^>]*value="In"/);
    expect(markup).not.toContain("Pick a field to see its values.");
  });

  it("checks is not for a filter that drops its values", () => {
    const selection = { ...latest.selection!, outcome: { ...latest.selection!.outcome!, operator: AnalysisFilter_Operator.NotIn } };
    expect(panel(clause("outcome"), selection)).toMatch(/<input[^>]*checked=""[^>]*value="NotIn"/);
  });

  it("offers the fields the other clauses leave, and the field its pair uses only under counts", () => {
    const offers = (markup: string, field: string) => markup.includes(`<span class="text-sm font-medium wrap-anywhere">${field}</span>`);
    const plain = panel(clause("comparator"));
    expect(offers(plain, "exposure")).toBe(false);
    expect(offers(plain, "comparator")).toBe(true);
    const counted = panel(clause("comparator"), { ...latest.selection!, counts: { events: "events", total: "total" } });
    expect(offers(counted, "exposure")).toBe(true);
    expect(offers(counted, "outcome")).toBe(false);
  });

  it("greys the sparse field, and offers the required fields first when nothing holds them", () => {
    expect(panel({ kind: "add" })).toMatch(/data-sparse[^>]*>.*region/);
    const markup = panel({ kind: "add" }, bare());
    expect(markup.indexOf("Usual fields")).toBeLessThan(markup.indexOf(">finding</h3>"));
  });

  it("says what the filters keep", () => {
    expect(panel(clause("outcome"))).toContain("Keeps 4 of 8 rows · 3 of 3 studies");
    expect(panel({ kind: "add" })).toContain("Applies when closed");
  });

  describe("under counts, on a field both arms use", () => {
    const shared = (counts?: { events: string; total: string }, field = "exposure") => ({
      ...latest.selection!,
      counts,
      exposure: { ...latest.selection!.exposure!, field, values: ["variant"] },
      comparator: { ...latest.selection!.exposure!, field, values: ["other"] },
    });
    const withCounts = { events: "events", total: "total" };

    it("disables the other arm's value, naming it, and leaves the arm's own value enabled", () => {
      const markup = panel(clause("exposure"), shared(withCounts));
      expect(markup).toMatch(/<input[^>]*disabled=""[^>]*\/><span>other · used by Comparator<\/span>/);
      expect(markup).toMatch(/<input[^>]*checked=""[^>]*\/><span>variant<\/span>/);
      expect(markup.match(/disabled=""/g)).toHaveLength(1);
    });

    it("holds each arm to the other's only under counts, and only on a shared field", () => {
      expect(panel(clause("exposure"), shared())).not.toContain("used by");
      expect(panel(clause("exposure"), { ...shared(withCounts), comparator: { ...shared().comparator!, field: "comparator" } })).not.toContain("used by");
    });
  });
});

describe("the counts picker", () => {
  const counted = () => {
    const withCounts = yourDataFixture(undefined, ["events", "total", "n_other"]);
    return dataOf(withCounts.runs[0]!, "s001", withCounts.vocabularies, withCounts.results);
  };
  const render = (counts?: { events: string; total: string }) =>
    renderToStaticMarkup(<CountsPicker data={counted()} counts={counts} comparability={undefined} topicId="t1" onSave={() => Promise.resolve()} />);

  it("preselects the frame's default while the selection has none, saved by Save counts", () => {
    const markup = render();
    expect(markup).toContain('<option value="events" selected="">events</option>');
    expect(markup).toContain('<option value="total" selected="">total</option>');
    expect(markup).toMatch(/<button[^>]*>Save counts<\/button>/);
    expect(markup).not.toMatch(/disabled=""[^>]*>Save counts/);
    expect(markup).not.toContain("Use ");
    expect(markup).not.toContain("No counts");
  });

  it("shows the selection's own pick, with Save counts off until the draft differs", () => {
    const markup = render({ events: "n_other", total: "total" });
    expect(markup).toContain('<option value="n_other" selected="">n_other</option>');
    expect(markup).toMatch(/disabled=""[^>]*>Save counts/);
    expect(markup).toContain("No counts");
    expect(countsText({ events: "n_other", total: "total" })).toBe("n_other of total");
  });

  it("names each study the draft can't read, says why, and offers to remove them", () => {
    const fixture = countsFixture();
    const run = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
    const spec = fixture.specs.filter((s) => s.id === SPEC).at(-1)!;
    const studies = spec.comparability!.studies.map((study) => (study.paperId === "p6" ? { ...study, rowId: study.exposedRowId, exposedRowId: "", comparatorRowId: "" } : study));
    const markup = renderToStaticMarkup(
      <CountsPicker data={run} counts={undefined} comparability={{ ...spec.comparability!, studies }} topicId="t1" onSave={() => Promise.resolve()} />,
    );
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("1 study can&#x27;t be read with these counts:");
    expect(markup).toContain("<a>A cohort report</a>: it names one row, and counts are read from two, one for each group.");
    expect(markup).toContain(
      "Remove these studies from the spec, or ask the agent to choose their rows again. The agent can propose a removed study again. Counts stay not set until you do.",
    );
    expect(markup).toMatch(/disabled=""[^>]*>Save counts/);
    expect(markup).toContain("Remove 1 study and save counts");
  });
});
