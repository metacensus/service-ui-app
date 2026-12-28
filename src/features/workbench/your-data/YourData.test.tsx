import { AnalysisFilter_Operator, AnalysisMeasure_Kind, AnalysisSpec_Change_Kind, AnalysisSpec_Part, UnsignedClient, type AnalysisSelection, type AnalysisSpec } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import type { ReactNode } from "react";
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
import { COUNT_TITLES } from "./derivedFixtures";
import { yourDataFixture } from "./fixtures";
import { PartLine } from "./PartLine";
import { atRest } from "./partsFixtures";
import { dataOf, type RunData, type Slot } from "./model";
import { SAVE_RULE } from "./save";

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));
vi.mock("./PapersLine", () => ({ PapersLine: () => null }));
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

/** The markup of the section under the app's toasts, which a write that fails after it unmounts raises. */
const markupOf = (node: ReactNode) => renderToStaticMarkup(<ToastProvider>{node}</ToastProvider>);

const handleOf = (spec: AnalysisSpec, write = vi.fn()): SpecHandle => ({
  view: { content: contentOf(spec) },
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
    const markup = markupOf(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toContain("Your data");
    for (const [label, value] of [["Outcome", "toxicity"], ["Exposure", "variant"], ["Comparator", "wild type"], ["Measure", "Odds ratio"], ["Values", "Reported"]])
      expect(markup).toContain(`>${label}</span><span class="text-sm break-words ">${value}</span>`);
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
  const render = (spec: SpecHandle) => markupOf(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);

  it("draws the question, the filters and the reading as three groups, each chip in one", () => {
    useRunData.mockReturnValue({ data, error: null });
    const markup = render(handleOf(latest));
    const groups = groupsOf(markup);
    expect(Object.keys(groups)).toEqual(["The question", "Filters", "Reading"]);
    const lines = (part: string) => [...part.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
    expect(lines(groups["The question"]!)).toEqual(["clause:outcome", "clause:exposure", "clause:comparator", "measure"]);
    expect(lines(groups["Reading"]!)).toEqual(["counts", "values", "tally"]);
    expect(groups["Filters"]).toContain("Add filter");
    expect(groups["Filters"]).not.toContain("No filters");
    expect(groups["Reading"]).toContain('id="wb-counts"');
  });

  it("says whether the question is ready, from the rule that holds a draft back", () => {
    useRunData.mockReturnValue({ data, error: null });
    const saved = groupsOf(render(handleOf(latest)));
    expect(saved["The question"]).toContain("ready");
    expect(saved["The question"]).not.toContain("all four needed to run");
    expect(saved["Filters"]).toContain("optional");
    const draft = { ...handleOf(latest), view: { content: draftFor("run-1", "s001") } };
    const markup = markupOf(<YourData topicId={TOPIC} view={draft.view} spec={draft} chat={chat} />);
    expect(groupsOf(markup)["The question"]).toContain("all four needed to run");
  });

  it("says No filters where there are none and the data set is not read", () => {
    useRunData.mockReturnValue({ data: undefined, error: null });
    const bare = handleOf({ ...latest, selection: { ...latest.selection!, filters: [] } });
    expect(groupsOf(render(bare))["Filters"]).toContain("No filters");
  });

  it("shows a data set that has not loaded by no id the spec holds, with no Add filter", () => {
    useRunData.mockReturnValue({ data: undefined, error: null });
    const spec = handleOf(latest);
    const markup = markupOf(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toContain("Unknown term");
    expect(markup).not.toContain("toxicity");
    expect(markup).not.toContain("Add filter");
  });

  it("shows a clause not yet set as Not set, and says when the data set could not be read", () => {
    const draft = { ...handleOf(latest), view: { content: draftFor("run-1", "s001") } };
    useRunData.mockReturnValue({ data, error: null });
    const markup = markupOf(<YourData topicId={TOPIC} view={draft.view} spec={draft} chat={chat} />);
    expect(markup.match(/>Not set</g)).toHaveLength(6);
    useRunData.mockReturnValue({ data: undefined, error: new Error("down") });
    expect(markupOf(<YourData topicId={TOPIC} view={draft.view} spec={draft} chat={chat} />)).toContain(
      "values could not be read",
    );
  });

  it("shows the counts as Not set until a selection holds them", () => {
    useRunData.mockReturnValue({ data, error: null });
    const spec = handleOf(latest);
    const markup = markupOf(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} />);
    expect(markup).toContain('>Counts</span><span class="text-sm break-words ">Not set</span>');
  });

  it("shows a control a proposal changes in its proposed state, with what it was beneath", async () => {
    useRunData.mockReturnValue({ data, error: null });
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake({ fixture })) });
    const store = new SpecStore(api, TOPIC);
    store.read(latest);
    store.preview({ selection: { includeDerived: true } });
    const spec = { ...handleOf(latest), view: store.view() };
    const proposed = [{ part: AnalysisSpec_Part.Derived, key: "", kind: AnalysisSpec_Change_Kind.Changed }];
    const markup = markupOf(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} proposed={proposed} />);
    expect(markup).toMatch(/data-proposed[^>]*>.*Reported and derived/);
    expect(markup).toContain("was Reported");
    expect(markup.match(/data-proposed/g)).toHaveLength(1);
    expect(groupsOf(markup)["Reading"]).toContain("data-proposed");
  });
});

describe("the agent's mark", () => {
  const set = (part: AnalysisSpec_Part) => (part === AnalysisSpec_Part.Outcome || part === AnalysisSpec_Part.Measure ? { revision: 4, by: "you", before: { ...latest, selection: undefined } } : undefined);
  const render = (props: Partial<Parameters<typeof YourData>[0]>) => {
    useRunData.mockReturnValue({ data, error: null });
    const spec = handleOf(latest);
    return markupOf(<YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={chat} {...props} />);
  };

  it("follows each chip the agent set with an agent trigger naming the revision and what the chip was, and no other", () => {
    const markup = render({ marks: { set } });
    expect(markup.match(/aria-label="agent, set in rev 4, was [^"]*"/g)).toHaveLength(2);
    expect(markup).toMatch(/>Outcome<\/span>.*aria-label="agent, set in rev 4, was [^"]*".*>Exposure</);
    expect(markup).toMatch(/>Measure<\/span>.*aria-label="agent, set in rev 4, was [^"]*".*>Counts</);
  });

  it("says in its hover what the chip was, using its line's words, and no reason where the proposal gave none", () => {
    const markup = render({ marks: { set } });
    expect(markup).toContain('aria-label="agent, set in rev 4, was not set"');
    expect(markup).not.toContain("The agent&#x27;s reason");
  });

  it("says a prior value as the line says it, and what a part held beyond a single value", () => {
    const before = (selection: AnalysisSpec["selection"]) => ({ revision: 4, by: "you", before: { ...latest, selection } as AnalysisSpec });
    const held = { ...latest.selection!, measure: AnalysisMeasure_Kind.OddsRatio, counts: { events: "n_a", total: "n_b" }, includeDerived: true };
    const marked = (part: AnalysisSpec_Part) => (part === AnalysisSpec_Part.Measure || part === AnalysisSpec_Part.Counts || part === AnalysisSpec_Part.Derived ? before(held) : undefined);
    const markup = render({ marks: { set: marked } });
    expect(markup).toContain('aria-label="agent, set in rev 4, was Odds ratio"');
    expect(markup).toContain('aria-label="agent, set in rev 4, was n_a of n_b"');
    expect(markup).toContain('aria-label="agent, set in rev 4, was Reported and derived"');
  });

  it("adds the agent's reason beside what changed on the chip it gave one for", () => {
    const why = "The responses are the event the question asks about.";
    const markup = render({ marks: { set: (part) => (part === AnalysisSpec_Part.Outcome ? { ...set(part)!, why } : set(part)) } });
    expect(markup).toContain(`aria-label="agent, set in rev 4, was not set. The agent&#x27;s reason: ${why}"`);
    expect(markup.match(/The agent&#x27;s reason/g)).toHaveLength(1);
    expect(markup).toContain('aria-label="agent, set in rev 4, was ');
  });

  it("draws no mark, and no flash, with no marks", () => {
    const markup = render({});
    expect(markup).not.toContain("agent, set in rev");
    expect(markup).not.toContain("data-applied");
  });

  it("shows the proposal and its was, and no mark, on a chip a proposal previews", () => {
    const proposed = [{ part: AnalysisSpec_Part.Outcome, key: "", kind: AnalysisSpec_Change_Kind.Changed }];
    const markup = render({ marks: { set }, proposed });
    expect(markup.match(/aria-label="agent, set in rev 4, was [^"]*"/g)).toHaveLength(1);
    expect(markup).toContain("was ");
  });
});

describe("a part line", () => {
  it("marks a pending proposal with a dot at rest, and not once it shows the proposed state", () => {
    const at = (props: Partial<Parameters<typeof PartLine>[0]>) =>
      renderToStaticMarkup(<PartLine partKey="clause:outcome" label="Outcome" value="toxicity" chosen={false} onChoose={() => {}} {...props} />);
    expect(at({ pending: true })).toContain("A proposal is pending");
    expect(at({})).not.toContain("A proposal is pending");
    expect(at({ pending: true, proposed: { was: "response" } })).not.toContain("A proposal is pending");
  });
});

const panel = (slot: Slot, selection: AnalysisSelection | undefined = latest.selection, title = "Outcome") =>
  renderToStaticMarkup(
    <FilterPanel data={data} selection={selection} slot={slot} title={title} includeDerived={false} {...atRest(selection, slot)} />,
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
    expect(markup).toMatch(/<th[^>]*><span class="sr-only">Value<\/span><\/th><th[^>]*><span class="sr-only">Is or is not<\/span><\/th><th[^>]*>Rows<\/th><th[^>]*>Papers<\/th>/);
    for (const gone of ["checkbox", "Keep rows where the value", "Applies when closed", 'name="operator"']) expect(markup).not.toContain(gone);
    expect(markup).toContain("What happened to the patient.");
    expect(markup).toMatch(/<td[^>]*>toxicity<\/td><td[^>]*><div role="group" aria-label="toxicity"[^>]*><button[^>]*aria-pressed="true"[^>]*>is<\/button><button[^>]*aria-pressed="false"[^>]*>is not<\/button><\/div><\/td><td[^>]*>4<\/td><td[^>]*>3<\/td>/);
    expect(markup).not.toContain('aria-label="survival"');
    expect(markup).toContain("Values with no rows are hidden");
    expect(markup).toContain("Keeps rows where the value is toxicity.");
    expect(markup).not.toContain("Pick a field to see its values.");
  });

  it("sets is not on each value of a filter that drops its values, and states the rule", () => {
    const selection = { ...latest.selection!, outcome: { ...latest.selection!.outcome!, operator: AnalysisFilter_Operator.NotIn } };
    const markup = panel(clause("outcome"), selection);
    expect(markup).toMatch(/aria-label="toxicity"[^>]*><button[^>]*aria-pressed="false"[^>]*>is<\/button><button[^>]*aria-pressed="true"[^>]*>is not<\/button>/);
    expect(markup).toContain("Leaves out rows where the value is toxicity.");
  });

  it("offers the fields the other clauses leave, and the field its pair uses only under counts", () => {
    const offers = (markup: string, field: string) => markup.includes(`${field}</span>`);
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
    expect(panel(clause("outcome"))).toContain("Keeps 4 of 8 rows · 3 of 3 papers");
    expect(panel({ kind: "add" })).toContain(SAVE_RULE);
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
      expect(markup).toMatch(/<td[^>]*>other · used by Comparator(<span[^>]*>[^<]*<\/span>)?<\/td><td[^>]*><div[^>]*><button[^>]*disabled=""[^>]*>is<\/button><button[^>]*disabled=""[^>]*>is not<\/button>/);
      expect(markup).toMatch(/aria-label="variant"[^>]*><button[^>]*aria-pressed="true"/);
      expect(markup.match(/disabled=""/g)).toHaveLength(2);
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

  it("starts with no pick while the selection holds none", () => {
    const markup = render();
    expect(markup.match(/<option value="" disabled="" selected="">Choose a field<\/option>/g)).toHaveLength(2);
    expect(markup).not.toMatch(/<option value="(events|total|n_other)" selected/);
    expect(markup).toMatch(/disabled=""[^>]*>Save counts/);
    expect(markup).not.toContain("No counts");
  });

  it("shows the selection's own pick, with Save counts off until the draft differs", () => {
    const markup = render({ events: "n_other", total: "total" });
    expect(markup).toContain('<option value="n_other" selected="">n_other</option>');
    expect(markup).toMatch(/disabled=""[^>]*>Save counts/);
    expect(markup).toContain("No counts");
    expect(countsText({ events: "n_other", total: "total" })).toBe("n_other of total");
  });
});
