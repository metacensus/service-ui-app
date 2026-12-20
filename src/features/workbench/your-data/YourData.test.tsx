import { AnalysisSpec_Change_Kind, AnalysisSpec_Part, UnsignedClient, type AnalysisSpec } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createFake } from "../fake/fake";
import { TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { contentOf, draftFor } from "../spec/model";
import { SpecStore } from "../spec/store";
import type { SpecHandle } from "../spec/useSpec";
import { FilterPicker } from "./AddFilter";
import { CountsPicker, countsText } from "./CountsPicker";
import { COUNT_TITLES, SPEC } from "./computedFixtures";
import { countsFixture } from "./countsFixtures";
import { yourDataFixture } from "./fixtures";
import { LabelledValue } from "./LabelledValue";
import { dataOf, type RunData } from "./model";

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));
// The papers, read for the studies' names, are not read here.
vi.mock("@/features/papers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/papers")>()),
  PaperLink: ({ paperId }: { paperId: string }) => <a>{COUNT_TITLES[paperId] ?? paperId}</a>,
}));
vi.mock("@tanstack/react-query", async (importActual) => {
  const actual = await importActual<typeof import("@tanstack/react-query")>();
  return { ...actual, useQuery: ((options: { queryKey: readonly unknown[] }) => (options.queryKey[0] === "papers" ? { data: undefined } : actual.useQuery(options as never))) as typeof actual.useQuery };
});

import YourData, { heldBy, ValueList } from "./YourData";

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
  it("is captioned, and names each control above its value", () => {
    useRunData.mockReturnValue({ data, error: null });
    const spec = handleOf(latest);
    const markup = renderToStaticMarkup(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toContain("Your data");
    expect(markup).toContain("Filters you set. Click a value to change it.");
    for (const [name, value] of [["Outcome", "toxicity"], ["Exposure", "variant"], ["Comparator", "wild type"], ["Measure", "Odds ratio"], ["Values", "Reported"]])
      expect(markup).toMatch(new RegExp(`${name}</span><span[^>]*><span[^>]*>${value}</span>`));
    expect(markup).toContain("Add filter");
    expect(markup).not.toContain("data-proposed");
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

describe("the filter picker", () => {
  const render = (filters = yourDataFilters()) =>
    renderToStaticMarkup(<FilterPicker data={data} filters={filters} includeDerived={false} submit="Add filter" onAdd={() => {}} onCancel={() => {}} />);
  const yourDataFilters = () => {
    const selection = latest.selection!;
    return [selection.outcome!, selection.exposure!, selection.comparator!];
  };

  it("lists the fields the clauses leave, each with its description, fill and count of values", () => {
    const markup = render();
    expect(markup).toContain("Search fields");
    expect(markup).not.toContain("Usual fields");
    expect(markup).toContain("setting");
    expect(markup).toContain("Where the patient was treated.");
    expect(markup).toContain("100% filled");
    expect(markup).toContain("2 values");
    expect(markup).toContain("13% filled");
  });

  it("offers the field its pair uses, since under counts the exposure and the comparator may share one", () => {
    const [outcome, exposure] = yourDataFilters();
    const offers = (markup: string, field: string) => markup.includes(`<span class="text-sm font-medium">${field}</span>`);
    const held = renderToStaticMarkup(
      <FilterPicker data={data} filters={[outcome!, exposure!]} includeDerived={false} submit="Set comparator" onAdd={() => {}} onCancel={() => {}} />,
    );
    expect(offers(held, exposure!.field)).toBe(false);
    const paired = renderToStaticMarkup(
      <FilterPicker data={data} filters={[outcome!, exposure!]} pairedWith={exposure} includeDerived={false} submit="Set comparator" onAdd={() => {}} onCancel={() => {}} />,
    );
    expect(offers(paired, exposure!.field)).toBe(true);
    expect(offers(paired, outcome!.field)).toBe(false);
  });

  it("greys the sparse field, and offers the required fields first when nothing holds them", () => {
    expect(render()).toMatch(/data-sparse[^>]*>.*region/);
    const markup = render([]);
    expect(markup.indexOf("Usual fields")).toBeLessThan(markup.indexOf("finding</h3>"));
  });

  it("says what the filters keep, with Add filter off until a value is ticked", () => {
    const markup = render();
    expect(markup).toContain("Keeps 4 of 8 rows · 3 of 3 studies");
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Add filter<\/button>/);
    expect(markup).toContain("Cancel");
    expect(markup).toContain("Pick a field to see its values.");
  });
});

describe("an arm's values", () => {
  const listed = (held: string[], values: string[]) => {
    const exposure = latest.selection!.exposure!;
    return renderToStaticMarkup(
      <ValueList data={data} includeDerived={false} filter={{ ...exposure, values }} held={held} onChange={() => {}} />,
    );
  };

  it("leave out the values the other arm holds", () => {
    const markup = listed(["other"], ["variant"]);
    expect(markup).toContain("variant ·");
    expect(markup).not.toContain("other ·");
    expect(listed([], ["variant"])).toContain("other ·");
  });

  it("keep one the arm already holds, so it can be unticked", () => {
    expect(listed(["variant"], ["variant", "other"])).toContain("variant ·");
  });

  it("are held to the other arm only under counts, and only on a shared field", () => {
    const exposure = { ...latest.selection!.exposure!, values: ["variant"] };
    const comparator = { ...exposure, values: ["other"] };
    const counts = { events: "events", total: "total" };
    const of = (patch: object) => ({ ...latest.selection!, exposure, comparator, ...patch });
    expect(heldBy(of({ counts }), "exposure", exposure.field)).toEqual(["other"]);
    expect(heldBy(of({ counts: undefined }), "exposure", exposure.field)).toEqual([]);
    expect(heldBy(of({ counts, comparator: { ...comparator, field: "elsewhere" } }), "exposure", exposure.field)).toEqual([]);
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
