import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnalysisSpec_Change_Kind as Kind, AnalysisSpec_Part as Part } from "@metacensus/library-api";
import { ProposalBlock, type ProposalBlockProps } from "./ProposalBlock";

const none = () => {};
const props = (over: Partial<ProposalBlockProps> = {}): ProposalBlockProps => ({
  effect: "Keeps all three studies poolable; leaves none out.",
  lines: [
    { change: { part: Part.Measure, key: "", kind: Kind.Changed }, where: "Measure", what: "Risk ratio", now: "now Odds ratio" },
    { change: { part: Part.Filter, key: "region", kind: Kind.Added }, where: "Filter", what: "region is EU", now: "new" },
  ],
  status: "live",
  busy: false,
  saving: false,
  runs: () => false,
  onPreview: none,
  onApply: none,
  onUndo: none,
  onDismiss: none,
  onRestore: none,
  ...over,
});
const used = { used: 1, of: 2, into: "filters" as const, leftOut: ["region is EU"], andRun: false };
const render = (over?: Partial<ProposalBlockProps>) => renderToStaticMarkup(<ProposalBlock {...props(over)} />);

describe("a live proposal", () => {
  const html = render();

  it("titles its changes, ticks one line each, and states its effect", () => {
    expect(html).toContain('aria-label="Proposal · 2 changes"');
    expect(html.match(/type="checkbox" class="mc-choice-input" checked=""/g)).toHaveLength(2);
    for (const text of ["Measure", "Risk ratio", "now Odds ratio", "Filter", "region is EU", "new"]) expect(html).toContain(text);
    expect(html).toContain("Keeps all three studies poolable; leaves none out.");
  });

  it("ticks a proposal's steps as one Model line", () => {
    const step = (key: string): ProposalBlockProps["lines"][number] => ({
      change: { part: Part.Step, key, kind: Kind.Added },
      where: "Step",
      what: `pool(${key})`,
      now: "new",
    });
    const model = render({ lines: [...props().lines, step("s1"), step("s2")] });
    expect(model).toContain('aria-label="Proposal · 3 changes"');
    expect(model.match(/type="checkbox"/g)).toHaveLength(3);
    expect(model).toContain("Model");
    expect(model).toContain("pool(s1), pool(s2)");
    expect(model).not.toContain(">Step<");
  });

  it("offers Use in my data while a line is not a filter, a Preview toggle and Dismiss, and is reached through its ticks", () => {
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).toMatch(/>Use 2 in my data</);
    expect(render({ lines: props().lines.slice(1) })).toMatch(/>Use 1 in my filters</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Preview</);
    expect(html).toMatch(/>Dismiss</);
  });

  it("names Apply and run when applying its ticked changes also runs them", () => {
    expect(render({ runs: () => true })).toMatch(/>Apply and run</);
  });

  it("applies nothing while the spec is saving", () => {
    expect(render({ saving: true })).toMatch(/disabled="">Use 2 in my data</);
  });
});

describe("a proposal no longer live", () => {
  it("folds once applied to the count it wrote and Undo", () => {
    const html = render({ status: "applied", applied: { ...used, andRun: true } });
    expect(html).toMatch(/Applied 1 change ·.*>Undo</);
    expect(html).not.toContain("checkbox");
  });

  it("folds a write to the lines used of all, the revision and what was left out, with Undo", () => {
    const html = render({ status: "applied", applied: used, revision: 4 });
    expect(html).toMatch(/Used 1 of 2 in your filters ·.*>Undo</);
    expect(html).toContain("rev 4 · region is EU left out");
    expect(render({ status: "applied", applied: { ...used, into: "data" } })).toMatch(/Used 1 of 2 in your data ·/);
  });

  it("drops the filters where a line is not Your data's, and the revision where none was made, with no Undo", () => {
    const html = render({ status: "applied", applied: { ...used, into: undefined, leftOut: [] }, onUndo: undefined });
    expect(html).toContain("Used 1 of 2<");
    expect(html).not.toContain("rev");
    expect(html).not.toContain("Undo");
  });

  it("says what an applied change leaves to do, and offers no Undo once a newer revision stands", () => {
    const html = render({ status: "applied", applied: used, note: "Confirm the studies below, then run it.", onUndo: undefined });
    expect(html).toContain("Confirm the studies below, then run it.");
    expect(html).not.toContain("Undo");
  });

  it("folds once dismissed to Restore", () => {
    expect(render({ status: "dismissed" })).toMatch(/Proposal dismissed ·.*>Restore</);
  });

  it("says it is superseded, and offers nothing to press", () => {
    const html = render({ status: "superseded" });
    expect(html).toContain("Superseded by a newer proposal.");
    expect(html).not.toContain("<button");
  });
});
