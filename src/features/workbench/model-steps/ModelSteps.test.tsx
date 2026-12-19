import { AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisSpec } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SpecContent } from "../spec/model";
import { draftFor } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { changedStep, stepsFixture } from "./fixtures";
import ModelSteps, { CAPTION, NO_PLAN } from "./ModelSteps";
import { askToChange, callOf, codeOf, quoteOf } from "./steps";

const saved = stepsFixture().specs[0]!;
const plan = saved.plan;
type Props = Parameters<typeof ModelSteps>[0];
const render = (content: SpecContent, over: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <ModelSteps topicId="t1" view={{ content }} spec={{} as SpecHandle} chat={{ fill: vi.fn(), explain: vi.fn() }} {...over} />,
  );

describe("the steps as written", () => {
  it("reads a step as its call and parameters", () => {
    expect(callOf(plan[0]!)).toBe("pool(method=random_effects)");
    expect(callOf(plan[1]!)).toBe("leave_one_out()");
  });

  it("names the step in what it asks to change and in what it quotes", () => {
    expect(askToChange(plan[0]!, 1)).toBe("I'd like to change step 1, pool(method=random_effects), so that ");
    expect(quoteOf(plan[1]!, 2)).toEqual({ element: "Agent's model, step 2", text: "leave_one_out()" });
  });

  it("puts a parameter on each line of the code", () => {
    expect(codeOf(plan[0]!)).toBe("pool(\n  method=random_effects\n)");
    expect(codeOf(plan[1]!)).toBe("leave_one_out()");
  });
});

describe("Agent's model", () => {
  const content = { ...draftFor("run-1", "s001"), plan };

  it("is labelled and captioned, with one numbered line per step in order", () => {
    const html = render(content);
    expect(html).toContain("Agent&#x27;s model");
    expect(html).toContain(CAPTION);
    expect(html.indexOf("pool(method=random_effects)")).toBeLessThan(html.indexOf("leave_one_out()"));
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it("marks the step a proposal changes, with what it was beneath", () => {
    const proposedPlan = [plan[0]!, { ...plan[1]!, call: "influence" }];
    const html = render({ ...content, plan: proposedPlan }, { proposed: changedStep, spec: { latest: saved as AnalysisSpec } as SpecHandle });
    expect(html).toMatch(/<li data-proposed="Changed">.*influence\(\).*was leave_one_out\(\)/);
    expect(html.match(/data-proposed/g)).toHaveLength(1);
    expect(html.match(/>was /g)).toHaveLength(1);
  });

  it("draws no was line for a step whose why alone changes", () => {
    const proposedPlan = [plan[0]!, { ...plan[1]!, why: "Another reason." }];
    const html = render({ ...content, plan: proposedPlan }, { proposed: changedStep, spec: { latest: saved as AnalysisSpec } as SpecHandle });
    expect(html).toMatch(/<li data-proposed="Changed">/);
    expect(html).not.toContain(">was ");
  });

  it("keeps a step the proposal removes after the rest, as only what it was", () => {
    const removed = [{ part: AnalysisSpec_Part.Step, key: "s2", kind: AnalysisSpec_Change_Kind.Removed }];
    const html = render({ ...content, plan: [plan[0]!] }, { proposed: removed, spec: { latest: saved as AnalysisSpec } as SpecHandle });
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toMatch(/<li data-proposed="Removed" class="list-none"><span class="block text-xs">was leave_one_out\(\)<\/span><\/li>/);
    expect(html.indexOf("pool(method=random_effects)")).toBeLessThan(html.indexOf("was leave_one_out()"));
  });

  it("dots a step the live proposal touches at rest, and not while it shows the proposed state", () => {
    expect(render(content, { marks: { pending: changedStep } }).match(/A proposal is pending/g)).toHaveLength(1);
    expect(render(content)).not.toContain("A proposal is pending");
    expect(render(content, { proposed: changedStep, marks: { pending: changedStep } })).not.toContain("A proposal is pending");
  });

  it("flashes the step an Apply wrote", () => {
    const html = render(content, { marks: { applied: changedStep } });
    expect(html.match(/data-applied/g)).toHaveLength(1);
    expect(html).toMatch(/<li data-applied="">.*leave_one_out/);
  });

  it("says the agent sets the steps when there is no plan", () => {
    const html = render(draftFor("run-1", "s001"));
    expect(html).toContain(NO_PLAN);
    expect(html).not.toContain("<ol");
  });
});
