// @vitest-environment jsdom
import { AnalysisMeasure_Kind, AnalysisSpec_Change_Kind, AnalysisSpec_Part, type AnalysisSpec } from "@metacensus/library-api";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpecContent } from "../spec/model";
import { draftFor } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { changedStep, stepsFixture } from "./fixtures";
import ModelSteps, { CAPTION, NO_PLAN } from "./ModelSteps";
import { askToChange, callOf, planCode, quoteOf } from "./steps";

const saved = stepsFixture().specs[0]!;
const plan = saved.plan;
type Props = Parameters<typeof ModelSteps>[0];
const render = (content: SpecContent, over: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <ModelSteps topicId="t1" view={{ content }} spec={{} as SpecHandle} chat={{ fill: vi.fn(), explain: vi.fn() }} {...over} />,
  );

describe("the steps as written", () => {
  it("reads a step as its call and parameters", () => {
    expect(callOf(plan[2]!)).toBe("pool(effect_sizes=s1, method=random_effects, tau_squared=reml)");
    expect(callOf(plan[5]!)).toBe("leave_one_out()");
  });

  it("names the step in what it asks to change and in what it quotes", () => {
    expect(askToChange(plan[5]!, 6)).toBe("I'd like to change step 6, leave_one_out(), so that ");
    expect(quoteOf(plan[5]!, 6)).toEqual({ element: "Agent's model, step 6", text: "leave_one_out()" });
  });

  it("writes the plan one step to a line", () => {
    expect(planCode(plan.slice(2))).toBe(
      "s3 = pool(effect_sizes=s1, method=random_effects, tau_squared=reml)\ns4 = heterogeneity(pool=s3)\ns5 = forest_plot(pool=s3, file=plot.svg)\ns6 = leave_one_out()",
    );
  });
});

describe("Agent's model", () => {
  const content = { ...draftFor("run-1", "s001"), plan };

  it("is labelled and captioned, with one numbered sentence per step in order, each with its why beneath", () => {
    const html = render(content);
    expect(html).toContain("Agent&#x27;s model");
    expect(html).toContain(CAPTION.replace("'", "&#x27;"));
    expect(html.indexOf("Works out the odds ratio of each study in")).toBeLessThan(html.indexOf("Sets aside row"));
    expect(html).toContain("Pools the studies");
    expect(html).toContain("Shows how far the studies disagree.");
    expect(html.indexOf("Works out")).toBeLessThan(html.indexOf("The studies report counts"));
    expect(html.indexOf("The studies report counts")).toBeLessThan(html.indexOf("Sets aside"));
    expect(html.match(/<li/g)).toHaveLength(6);
  });

  it("gives each row the grid that hangs a wrapped line under the sentence", () => {
    expect(render(content).match(/<li class="grid list-none grid-cols-\[20px_1fr\] gap-x-1"/g)).toHaveLength(6);
  });

  it("reads a step with no sentence as its call, and a reference as a chip", () => {
    const html = render(content);
    expect(html).toContain('<code class="break-all">leave_one_out()</code>');
    expect(html).toContain("step 1</span>");
  });

  it("draws Readable and not Calls by default, with the choice between them", () => {
    const html = render(content);
    expect(html).toContain("Show steps as");
    expect(html).toContain("Readable");
    expect(html).not.toContain('aria-label="Calls"');
  });

  it("marks the step a proposal changes, with what it was beneath", () => {
    const proposedPlan = [...plan.slice(0, 5), { ...plan[5]!, call: "influence" }];
    const html = render({ ...content, plan: proposedPlan }, { proposed: changedStep, spec: { latest: saved as AnalysisSpec } as SpecHandle });
    expect(html).toMatch(/<li class="[^"]*" data-proposed="Changed">.*influence\(\).*was leave_one_out\(\)/);
    expect(html.match(/data-proposed/g)).toHaveLength(1);
    expect(html.match(/>was /g)).toHaveLength(1);
  });

  it("draws no was line for a step whose why alone changes", () => {
    const proposedPlan = [...plan.slice(0, 5), { ...plan[5]!, why: "Another reason." }];
    const html = render({ ...content, plan: proposedPlan }, { proposed: changedStep, spec: { latest: saved as AnalysisSpec } as SpecHandle });
    expect(html).toMatch(/<li class="[^"]*" data-proposed="Changed">/);
    expect(html).not.toContain(">was ");
  });

  it("keeps a step the proposal removes after the rest, as only what it was", () => {
    const removed = [{ part: AnalysisSpec_Part.Step, key: "s6", kind: AnalysisSpec_Change_Kind.Removed }];
    const html = render({ ...content, plan: plan.slice(0, 5) }, { proposed: removed, spec: { latest: saved as AnalysisSpec } as SpecHandle });
    expect(html.match(/<li/g)).toHaveLength(6);
    expect(html).toMatch(/<li data-proposed="Removed" class="[^"]*"><span class="col-start-2 block text-xs break-all">was leave_one_out\(\)<\/span><\/li>/);
    expect(html.indexOf("Draws each study")).toBeLessThan(html.indexOf("was leave_one_out()"));
  });

  it("dots a step the live proposal touches at rest, and not while it shows the proposed state", () => {
    expect(render(content, { marks: { pending: changedStep } }).match(/A proposal is pending/g)).toHaveLength(1);
    expect(render(content)).not.toContain("A proposal is pending");
    expect(render(content, { proposed: changedStep, marks: { pending: changedStep } })).not.toContain("A proposal is pending");
  });

  it("flashes the step an Apply wrote", () => {
    const html = render(content, { marks: { applied: changedStep } });
    expect(html.match(/data-applied/g)).toHaveLength(1);
    expect(html).toMatch(/<li class="[^"]*" data-applied="">.*leave_one_out/);
  });

  it("says the agent sets the steps when there is no plan", () => {
    const html = render(draftFor("run-1", "s001"));
    expect(html).toContain(NO_PLAN);
    expect(html).not.toContain("<ol");
  });
});

describe("a plan whose measure is not the selection's", () => {
  const content = (measure: string): SpecContent => ({
    ...stepsFixture().specs[0]!,
    plan: [{ step: "s1", call: "effect_sizes", params: [{ name: "measure", value: measure }], why: "" }],
  });

  it("names the step and both measures", () => {
    const html = render({ ...content("risk_ratio"), selection: { ...saved.selection!, measure: AnalysisMeasure_Kind.OddsRatio } });
    expect(html).toContain("Step s1 computes Risk ratio, but the Measure is Odds ratio.");
  });

  it("says a run fails until they match, and how to make them", () => {
    const html = render({ ...content("risk_ratio"), selection: { ...saved.selection!, measure: AnalysisMeasure_Kind.OddsRatio } });
    expect(html).toContain("A run will fail until they match.");
    expect(html).toContain("set the Measure under Your data to match");
  });

  it("says a step that names no measure, or one the app does not know, and does not suggest setting Measure to match", () => {
    const none = render({ ...content("odds_ratio"), plan: [{ step: "s1", call: "effect_sizes", params: [], why: "" }], selection: { ...saved.selection!, measure: AnalysisMeasure_Kind.OddsRatio } });
    expect(none).toContain("Step s1 names no measure, so a run will fail until it names one.");
    expect(none).not.toContain("to match");
    const odd = render({ ...content("log_odds"), selection: { ...saved.selection!, measure: AnalysisMeasure_Kind.OddsRatio } });
    expect(odd).toContain("Step s1 names a measure the app does not know, log_odds, so a run will fail");
    expect(odd).not.toContain("to match");
  });

  it("says nothing when they agree", () => {
    expect(render({ ...content("odds_ratio"), selection: { ...saved.selection!, measure: AnalysisMeasure_Kind.OddsRatio } })).not.toContain("computes");
  });
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Agent's model, by clicks", () => {
  let root: Root | undefined;
  let host: HTMLElement | undefined;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = host = undefined;
  });
  const mount = (chat = { fill: vi.fn(), explain: vi.fn() }) => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root!.render(<ModelSteps topicId="t1" view={{ content: { ...draftFor("run-1", "s001"), plan } }} spec={{} as SpecHandle} chat={chat} />));
    return chat;
  };
  const click = (el: Element) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const named = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name);

  it("draws Readable or Calls, never both", () => {
    mount();
    expect(host!.querySelectorAll("li")).toHaveLength(6);
    expect(host!.querySelector('pre[aria-label="Calls"]')).toBeNull();
    click(host!.querySelector<HTMLInputElement>('input[value="calls"]')!);
    expect(host!.querySelector("li")).toBeNull();
    expect(host!.querySelector('pre[aria-label="Calls"]')?.textContent).toBe(planCode(plan));
    click(host!.querySelector<HTMLInputElement>('input[value="readable"]')!);
    expect(host!.querySelectorAll("li")).toHaveLength(6);
    expect(host!.querySelector("pre")).toBeNull();
  });

  it("opens a step to Ask to change and Explain this, and no View code", () => {
    const chat = mount();
    click(host!.querySelector("li button")!);
    expect(named("View code")).toBeUndefined();
    click(named("Explain this")!);
    expect(chat.explain).toHaveBeenCalledWith(quoteOf(plan[0]!, 1));
    expect(named("Ask to change")).toBeDefined();
  });
});
