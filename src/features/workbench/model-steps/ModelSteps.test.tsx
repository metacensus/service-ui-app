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
import { askToChange, callOf, paramNote, planCode, quoteOf, stepNote } from "./steps";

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

  it("is labelled and captioned, with one numbered sentence per step in order, with no why drawn on the page", () => {
    const html = render(content);
    expect(html).toContain(">Model</h3>");
    expect(html).toContain(CAPTION.replace("'", "&#x27;"));
    expect(html.indexOf("Works out the odds ratio of each study in")).toBeLessThan(html.indexOf("Sets aside row"));
    expect(html).toContain("Pools the studies");
    // A reason is in a tooltip's name until hover, and in no text node of the page.
    for (const step of plan) expect(html).not.toContain(`>${step.why}`);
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

  it("draws no mark for a plan the agent set nothing of", () => {
    const html = render(content, { marks: { set: () => undefined } });
    expect(html).not.toContain("data-agent");
    expect(html).not.toContain("Set by the agent");
  });

  it("highlights the one step the agent set and the one parameter it changed, and marks the heading with the revision", () => {
    const before = { ...saved, plan: plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.map((p) => (p.name === "method" ? { ...p, value: "fixed_effect" } : p)) } : s)) } as AnalysisSpec;
    const html = render(content, { marks: { set: (part, key) => (part === AnalysisSpec_Part.Step && key === "s3" ? { revision: 4, by: "you", before } : undefined) } });
    expect(html.match(/data-agent-step="/g)).toEqual(['data-agent-step="']);
    expect(html).toContain('data-agent-step="s3"');
    expect(html.match(/data-agent-param="/g)).toHaveLength(1);
    expect(html).toMatch(/data-agent-param="method">letting each study have its own true effect</);
    expect(html).not.toContain("method=random_effects");
    expect(html).not.toContain("The agent changed");
    expect(html).toContain('aria-label="Set by the agent, in rev 4"');
  });

  it("marks the call of a step with no sentence, and marks none for a parameter its template does not say", () => {
    // s6 has no template, and it gained a parameter
    const bare = { ...plan[5]!, params: [{ name: "alpha", value: "0.1" }] };
    const html = render({ ...content, plan: [...plan.slice(0, 5), bare] }, { marks: { set: (part, key) => (part === AnalysisSpec_Part.Step && key === "s6" ? { revision: 4, by: "you", before: { ...saved, plan: plan.slice(0, 5) } as AnalysisSpec } : undefined) } });
    expect(html).toMatch(/leave_one_out\(<span class="[^"]*" data-agent-param="alpha">alpha=0.1<\/span>\)/);
    // s3 gained a parameter its template never says: the step is marked and no words are
    const extra = plan.map((s) => (s.step === "s3" ? { ...s, params: [...s.params, { name: "alpha", value: "0.1" }] } : s));
    const before = { ...saved, plan } as AnalysisSpec;
    const marked = render({ ...content, plan: extra }, { marks: { set: (part, key) => (part === AnalysisSpec_Part.Step && key === "s3" ? { revision: 4, by: "you", before } : undefined) } });
    expect(marked).toContain('data-agent-step="s3"');
    expect(marked).not.toContain("data-agent-param");
    expect(marked).not.toContain("The agent changed");
  });

  it("marks the words of a parameter the template says, and no other words of the sentence", () => {
    const before = { ...saved, plan: plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.map((p) => (p.name === "tau_squared" ? { ...p, value: "dersimonian_laird" } : p)) } : s)) } as AnalysisSpec;
    const html = render(content, { marks: { set: (part, key) => (part === AnalysisSpec_Part.Step && key === "s3" ? { revision: 4, by: "you", before } : undefined) } });
    expect(html).toMatch(/data-agent-param="tau_squared">restricted maximum likelihood</);
    expect(html).not.toContain("tau_squared=reml");
    expect(html.match(/data-agent-param="/g)).toHaveLength(1);
  });

  it("names every parameter of a step the agent added, and the latest revision of several", () => {
    const only = { ...saved, plan: plan.filter((s) => s.step !== "s6") } as AnalysisSpec;
    const earlier = { ...saved, plan: plan.map((s) => (s.step === "s4" ? { ...s, params: [] } : s)) } as AnalysisSpec;
    const set = (part: AnalysisSpec_Part, key = "") => (part === AnalysisSpec_Part.Step && key === "s6" ? { revision: 5, by: "you", before: only } : part === AnalysisSpec_Part.Step && key === "s4" ? { revision: 3, by: "you", before: earlier } : undefined);
    const html = render(content, { marks: { set } });
    expect(html.match(/data-agent-step="/g)).toHaveLength(2);
    expect(html.match(/data-agent-param="pool"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Set by the agent, in rev 5"');
  });

  it("shows a previewed proposal's step as the proposal and not as the agent's", () => {
    const set = () => ({ revision: 4, by: "you", before: saved as AnalysisSpec });
    const html = render(content, { proposed: changedStep, marks: { set } });
    expect(html).not.toContain('data-agent-step="s6"');
  });
  it("says the agent sets the steps when there is no plan", () => {
    const html = render(draftFor("run-1", "s001"));
    expect(html).toContain(NO_PLAN);
    expect(html).not.toContain("<ol");
  });
});

describe("what a highlight says on hover", () => {
  const swap = (name: string, value: string) => plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.map((p) => (p.name === name ? { ...p, value } : p)) } : s));
  const pool = plan[2]!;
  const changed = pool.params.filter((p) => p.name === "method");

  it("carries the template's words for the parameter and, after them, the step's reason", () => {
    const after = { ...pool, params: pool.params.map((p) => (p.name === "method" ? { ...p, value: "fixed_effect" } : p)) };
    const planAfter = swap("method", "fixed_effect");
    expect(paramNote(planAfter, after, after.params.find((p) => p.name === "method")!)).toBe(
      "Changed by the agent: treating them as sharing one true effect. The agent's reason: Studies differ in dose, so effects are not assumed equal.",
    );
    expect(stepNote(planAfter, after, [after.params.find((p) => p.name === "method")!])).toContain("Changed by the agent: treating them as sharing one true effect.");
  });

  it("never falls back to name=value where the template has words", () => {
    expect(paramNote(plan, pool, changed[0]!)).not.toContain("method=");
  });

  it("shows only what changed for a step with no reason, and falls back to name=value where the template has none", () => {
    const bare = { step: "s7", call: "mystery", params: [{ name: "alpha", value: "0.1" }], why: "" };
    expect(paramNote([bare], bare, bare.params[0]!)).toBe("Changed by the agent: alpha=0.1.");
    expect(stepNote([bare], bare, bare.params)).toBe("Changed by the agent: alpha=0.1.");
  });

  it("says a step set with no parameter changed was set by the agent, and a step the agent left alone says its reason alone", () => {
    expect(stepNote(plan, pool, [])).toBe("Set by the agent. The agent's reason: Studies differ in dose, so effects are not assumed equal.");
    expect(stepNote(plan, pool, undefined)).toBe("The agent's reason: Studies differ in dose, so effects are not assumed equal.");
    expect(stepNote([{ ...pool, why: "" }], { ...pool, why: "" }, undefined)).toBeUndefined();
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

  it("draws the same highlights in Calls, one parameter inside one step, with the plan's text unchanged", () => {
    const before = { ...saved, plan: plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.map((p) => (p.name === "method" ? { ...p, value: "fixed_effect" } : p)) } : s)) } as AnalysisSpec;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const marks = { set: (part: AnalysisSpec_Part, key = "") => (part === AnalysisSpec_Part.Step && key === "s3" ? { revision: 4, by: "you", before } : undefined) };
    act(() => root!.render(<ModelSteps topicId="t1" view={{ content: { ...draftFor("run-1", "s001"), plan } }} spec={{} as SpecHandle} chat={{ fill: vi.fn(), explain: vi.fn() }} marks={marks} />));
    click(host.querySelector<HTMLInputElement>('input[value="calls"]')!);
    const calls = host.querySelector('pre[aria-label="Calls"]')!;
    expect(calls.textContent).toBe(planCode(plan));
    expect([...calls.querySelectorAll("[data-agent-step]")].map((e) => e.getAttribute("data-agent-step"))).toEqual(["s3"]);
    expect([...calls.querySelectorAll("[data-agent-param]")].map((e) => e.textContent)).toEqual(["method=random_effects"]);
  });

  it("sends an Explain this about the model from the heading mark's Ask why", () => {
    const chat = { fill: vi.fn(), explain: vi.fn() };
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const marks = { set: (part: AnalysisSpec_Part, key = "") => (part === AnalysisSpec_Part.Step && key === "s6" ? { revision: 4, by: "you", before: { ...saved, plan: [] } as AnalysisSpec } : undefined) };
    act(() => root!.render(<ModelSteps topicId="t1" view={{ content: { ...draftFor("run-1", "s001"), plan } }} spec={{} as SpecHandle} chat={chat} marks={marks} />));
    click(host.querySelector('button[aria-label="Set by the agent, in rev 4"]')!);
    expect(document.body.textContent).toContain("Set by the agent's proposal in rev 4, used by you.");
    click(named("Ask why")!);
    expect(chat.explain).toHaveBeenCalledWith({ element: "Agent's model", text: planCode(plan) });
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
