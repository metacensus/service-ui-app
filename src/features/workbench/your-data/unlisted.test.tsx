import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSpec } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TOPIC } from "../fake/fixtures";
import { contentOf } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { dataOf, fieldOf, labelOf, refusedAlert, refusedLabels, refusedOf, refusedText, statsOf, tickedOffered, unlistedText, type RunData } from "./model";
import { UNLISTED_SPECS, unlistedFixture } from "./unlistedFixtures";

const { useRunData } = vi.hoisted(() => ({ useRunData: vi.fn() }));
vi.mock("./useRunData", () => ({ useRunData }));

import { FilterPanel } from "./FilterPanel";
import YourData from "./YourData";

const fixture = unlistedFixture();
const data = dataOf(fixture.runs[0]!, "s001", fixture.vocabularies, fixture.results);
const keeps = (field: string, values: string[]): AnalysisFilter => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });
const latest = (id: string) => fixture.specs.filter((s) => s.id === id).at(-1)!;

describe("values a field's list does not offer", () => {
  it("leaves a retired id out of the values, and counts its rows", () => {
    const outcome = statsOf(data, fieldOf(data, "outcome")!);
    expect(outcome.values.map((v) => [v.id, v.rows])).toEqual([
      ["toxicity", 4],
      ["response", 2],
      ["survival", 0],
    ]);
    expect(outcome.unlisted).toEqual({ rows: 2, retired: ["tox"], never: [] });
    expect(unlistedText(outcome.unlisted)).toBe("2 rows hold a value that can't be picked: it was retired from the list.");
  });

  it("words an id no vocabulary held, and a field holding both kinds", () => {
    expect(unlistedText({ rows: 1, retired: [], never: ["home"] })).toBe("1 row holds a value that can't be picked: it was never in the list.");
    const setting = statsOf(data, fieldOf(data, "setting")!);
    expect(setting.values.map((v) => v.id)).toEqual(["inpatient", "outpatient"]);
    expect(setting.unlisted).toEqual({ rows: 2, retired: ["ward"], never: ["home"] });
    expect(unlistedText({ rows: 5, retired: ["ward"], never: ["home"] })).toBe(
      "5 rows hold values that can't be picked: some were retired from the list, and some were never in it.",
    );
  });

  it("names a refused value's reason and the current entry that replaces it", () => {
    expect(refusedOf(data, keeps("outcome", ["tox", "toxicity"]))).toEqual([
      { id: "tox", reason: "retired", why: "Duplicate of another entry", replacement: { id: "toxicity", label: "toxicity" } },
    ]);
    expect(refusedOf(data, keeps("setting", ["ward", "home"]))).toEqual([
      { id: "ward", reason: "retired", why: "Entered in error" },
      { id: "home", reason: "never" },
    ]);
    expect(refusedText({ id: "tox", reason: "retired", why: "Duplicate of another entry", replacement: { id: "toxicity", label: "toxicity" } })).toBe(
      "A value was retired from the list (Duplicate of another entry), and “toxicity” replaces it. Tick a value to replace it: no change to this analysis saves while it holds it.",
    );
    expect(refusedText({ id: "ward", reason: "retired", why: "Entered in error" })).toBe(
      "A value was retired from the list (Entered in error). Tick a value to replace it: no change to this analysis saves while it holds it.",
    );
    expect(refusedText({ id: "home", reason: "never" })).toBe("A value was never in the list. Tick a value to replace it: no change to this analysis saves while it holds it.");
  });

  it("reads an id no vocabulary lists as Unknown term, not as the id", () => {
    expect(labelOf(data, fieldOf(data, "outcome"), "zzz")).toBe("Unknown term");
    expect(labelOf(data, fieldOf(data, "outcome"), "tox")).toBe("toxicity");
  });

  it("tells refused values apart by the paper's spelling, else by kind and number", () => {
    const outcome = fieldOf(data, "outcome");
    const refused = refusedOf(data, keeps("outcome", ["tox"]));
    expect(refusedLabels(data, outcome, refused)).toEqual(["tox"]);
    const bare = { ...data, rows: [] };
    const two = [{ id: "a", reason: "retired" as const }, { id: "b", reason: "retired" as const }, { id: "c", reason: "never" as const }];
    expect(refusedLabels(bare, outcome, two)).toEqual(["Retired value 1", "Retired value 2", "Unlisted value"]);
  });

  it("refuses nothing of a field with no vocabulary, or before the data loads", () => {
    const free: RunData = { ...data, fields: data.fields.map((f) => (f.name === "setting" ? { ...f, vocabulary: "" } : f)) };
    expect(refusedOf(free, keeps("setting", ["home"]))).toEqual([]);
    expect(refusedOf(undefined, keeps("outcome", ["tox"]))).toEqual([]);
  });

  it("drops every refused value from a change, and keeps a change from leaving no current value", () => {
    const tox = keeps("outcome", ["tox"]);
    expect(tickedOffered(data, tox, "toxicity", true)).toEqual(["toxicity"]);
    expect(tickedOffered(data, tox, "tox", false)).toEqual([]);
    expect(tickedOffered(data, keeps("setting", ["ward", "outpatient"]), "ward", false)).toEqual(["outpatient"]);
    expect(tickedOffered(data, keeps("setting", ["ward", "outpatient"]), "outpatient", false)).toEqual([]);
  });

  it("ticks a value already ticked as it is, so a second press before the first saves means the same", () => {
    const setting = keeps("setting", ["inpatient", "outpatient"]);
    expect(tickedOffered(data, setting, "inpatient", true)).toEqual(["inpatient", "outpatient"]);
    expect(tickedOffered(data, keeps("setting", ["outpatient"]), "inpatient", false)).toEqual(["outpatient"]);
  });

  it("words the section's alert for one clause and for several", () => {
    const tox = { id: "tox", reason: "retired" as const };
    expect(refusedAlert([{ label: "Outcome", refused: [tox] }])).toBe(
      "Outcome holds a value, which its list doesn't offer. No change to this analysis saves until it is replaced: open it and tick another value.",
    );
    expect(refusedAlert([{ label: "Outcome", refused: [tox] }, { label: "setting", refused: [{ id: "fatigue", reason: "never" }] }])).toBe(
      "Outcome holds a value and setting holds a value, which their lists don't offer. No change to this analysis saves until each is replaced: open it and tick another value.",
    );
  });
});

const list = (filter: AnalysisFilter) =>
  renderToStaticMarkup(
    <FilterPanel
      data={data}
      selection={{ ...latest(UNLISTED_SPECS.tox).selection!, outcome: filter }}
      slot={{ kind: "clause", clause: "outcome" }}
      title="Outcome"
      includeDerived
      onCommit={() => {}}
      close={() => {}}
    />,
  );

describe("a panel holding a refused value", () => {
  it("lists it first, ticked and marked, with its line and the rows line", () => {
    const markup = list(keeps("outcome", ["tox"]));
    expect([...markup.matchAll(/<span>([^<]*)<\/span><\/label>/g)].map((m) => m[1])).toEqual([
      "tox · not in the list",
      "toxicity",
      "response",
    ]);
    expect(markup).toContain("A value was retired from the list (Duplicate of another entry), and “toxicity” replaces it.");
    expect(markup).toContain("2 rows hold a value that can&#x27;t be picked: it was retired from the list.");
  });

  it("disables the refused value when it is the only one", () => {
    const markup = list(keeps("outcome", ["tox"]));
    expect(markup).toContain('disabled="" checked=""/><span>tox · not in the list');
    expect(markup.match(/disabled=""/g)).toHaveLength(1);
  });
});

const handleOf = (spec: AnalysisSpec): SpecHandle => ({
  view: { content: contentOf(spec), revision: spec.revision },
  latest: spec,
  content: contentOf(spec),
  write: vi.fn(),
  preview: () => {},
  saving: false,
  notice: undefined,
  isPending: false,
  error: null,
  refetch: () => {},
});

const yourData = (id: string) => {
  useRunData.mockReturnValue({ data, error: null });
  const spec = handleOf(latest(id));
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <YourData topicId={TOPIC} view={spec.view!} spec={spec} chat={{ fill: () => {}, explain: () => {} }} />
      </ToastProvider>
    </QueryClientProvider>,
  );
};

describe("Your data, for an analysis holding a refused value", () => {
  it("names each clause or filter holding one in an alert", () => {
    expect(yourData(UNLISTED_SPECS.tox)).toContain("Outcome holds a value, which its list doesn&#x27;t offer.");
    expect(yourData(UNLISTED_SPECS.home)).toContain("Setting holds a value, which its list doesn&#x27;t offer.");
    expect(yourData(UNLISTED_SPECS.tox)).not.toMatch(/\btox\b/);
    expect(yourData("as2")).not.toContain("which its list");
  });
});
