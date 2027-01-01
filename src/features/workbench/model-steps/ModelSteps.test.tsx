// @vitest-environment jsdom
import { AnalysisMeasure_Kind, AnalysisSpec_Part, type AnalysisCall, type AnalysisSpec } from "@metacensus/library-api";
import type { AnalysisSpecChange } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CALLS } from "../fake/fixtures";
import type { Marks } from "../proposals/model";
import type { SpecContent } from "../spec/model";
import { draftFor } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import { changedStep, stepsFixture } from "./fixtures";
import ModelSteps, { CAPTION, NO_PLAN } from "./ModelSteps";
import { askToChange, callOf, paramNote, planCode, quoteOf, removedNote, stepNote } from "./steps";
import { callsQuery } from "./queries";

const saved = stepsFixture().specs[0]!;
const plan = saved.plan;
type Props = Parameters<typeof ModelSteps>[0];
/** The page's query client holding the registry, which a step reads its sentence from; with `calls` of none, the registry still loading. */
const withRegistry = (node: ReactNode, calls: readonly AnalysisCall[] = CALLS) => {
  const client = new QueryClient();
  if (calls.length > 0) client.setQueryData(callsQuery.queryKey, [...calls]);
  return <QueryClientProvider client={client}>{node}</QueryClientProvider>;
};
const render = (content: SpecContent, over: Partial<Props> = {}, calls: readonly AnalysisCall[] = CALLS) =>
  renderToStaticMarkup(
    withRegistry(<ModelSteps topicId="t1" view={{ content }} spec={{} as SpecHandle} chat={{ fill: vi.fn(), explain: vi.fn() }} {...over} />, calls),
  );

/** What `marks.set` says of one revision's authorship: the revision, who used the proposal, the revision before it, and the agent's reason where it gave one. */
const by = (revision: number, before: AnalysisSpec, why?: string) => ({ revision, by: "you", before, ...(why ? { why } : {}) });
/** The marks of an agent that set step `key`, its `params` by name each with what its mark says, or nothing for a parameter a member has since edited. `whole` is the mark of the step itself. */
const agentSet = (key: string, params: Record<string, ReturnType<typeof by> | undefined>, whole = Object.values(params).find(Boolean)): Marks => ({
  set: (part, k = "", param) => (part === AnalysisSpec_Part.Step && k === key ? (param === undefined ? whole : params[param]) : undefined),
});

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
    expect(html.indexOf("Works out the odds ratio of each study in")).toBeLessThan(html.indexOf("Sets aside study 2"));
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
    const removed: AnalysisSpecChange[] = [{ part: AnalysisSpec_Part.Step, key: "s6", kind: "Removed" }];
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
    const html = render(content, { marks: agentSet("s3", { method: by(4, saved as AnalysisSpec) }) });
    expect(html.match(/data-agent-step="/g)).toEqual(['data-agent-step="']);
    expect(html).toContain('data-agent-step="s3"');
    expect(html.match(/data-agent-param="/g)).toHaveLength(1);
    expect(html).toMatch(/data-agent-param="method">letting each study have its own true effect, with the variation between studies estimated by <\/span>restricted maximum likelihood\./);
    expect(html).not.toContain("method=random_effects");
    expect(html).not.toContain("The agent changed");
    expect(html).toContain('aria-label="Set by the agent, in rev 4"');
  });

  it("marks the call of a step with no sentence, and marks none for a parameter the registry's words do not say", () => {
    // s6 has no registry entry, and it gained a parameter
    const bare = { ...plan[5]!, params: [{ name: "alpha", value: "0.1" }] };
    const html = render({ ...content, plan: [...plan.slice(0, 5), bare] }, { marks: agentSet("s6", { alpha: by(4, saved as AnalysisSpec) }) });
    expect(html).toMatch(/leave_one_out\(<span class="[^"]*" data-agent-param="alpha">alpha=0.1<\/span>\)/);
    // s3 gained a parameter its call's sentence never says: the step is marked and no words are
    const extra = plan.map((s) => (s.step === "s3" ? { ...s, params: [...s.params, { name: "alpha", value: "0.1" }] } : s));
    const marked = render({ ...content, plan: extra }, { marks: agentSet("s3", { alpha: by(4, saved as AnalysisSpec) }) });
    expect(marked).toContain('data-agent-step="s3"');
    expect(marked).not.toContain("data-agent-param");
    expect(marked).not.toContain("The agent changed");
  });

  it("marks the words of a parameter the sentence says, and no other words of it", () => {
    const html = render(content, { marks: agentSet("s3", { tau_squared: by(4, saved as AnalysisSpec) }) });
    expect(html).toMatch(/data-agent-param="tau_squared">restricted maximum likelihood</);
    expect(html).not.toContain("tau_squared=reml");
    expect(html.match(/data-agent-param="/g)).toHaveLength(1);
  });

  it("marks a step whose sentence says each study, and gives its hover", () => {
    const html = render(content, { marks: agentSet("s1", { measure: by(4, saved as AnalysisSpec) }) });
    expect(html).toContain('data-agent-step="s1"');
    expect(html).toMatch(/data-agent-step="s1".*data-agent-param="measure">odds ratio<\/span> of each study/);
    expect(html).toContain('aria-label="Changed by the agent: odds ratio.');
    expect(html.match(/data-agent-step="/g)).toHaveLength(1);
  });

  it("marks the chip of a reference parameter the agent changed", () => {
    const html = render(content, { marks: agentSet("s3", { effect_sizes: by(4, saved as AnalysisSpec) }) });
    expect(html).toMatch(/data-agent-param="effect_sizes"><[^>]*>step 1</);
  });

  it("marks only the parameters whose own walk the agent still holds, so a member's later edit of one clears only that one", () => {
    const html = render(content, { marks: agentSet("s3", { method: by(3, saved as AnalysisSpec), tau_squared: undefined }, by(3, saved as AnalysisSpec)) });
    expect(html.match(/data-agent-param="/g)).toHaveLength(1);
    expect(html).toContain('data-agent-param="method"');
  });

  it("names every parameter of a step the agent added, and the latest revision of several", () => {
    const only = { ...saved, plan: plan.filter((s) => s.step !== "s6") } as AnalysisSpec;
    const s6 = agentSet("s6", {}, by(5, only));
    const s4 = agentSet("s4", { pool: by(3, saved as AnalysisSpec) });
    const set: Marks["set"] = (part, key, param) => s6.set?.(part, key, param) ?? s4.set?.(part, key, param);
    const html = render(content, { marks: { set } });
    expect(html.match(/data-agent-step="/g)).toHaveLength(2);
    expect(html.match(/data-agent-param="pool"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Set by the agent, in rev 5"');
  });

  const gone = (step: (typeof plan)[number], after: string | undefined) => ({ revision: 4, userId: "u1", by: "you", before: saved as AnalysisSpec, step, after });
  const goneParam = (name: string, value: string, stepKey = "s3") => ({
    revision: 4,
    userId: "u1",
    by: "you",
    before: saved as AnalysisSpec,
    step: plan.find((s) => s.step === stepKey)!,
    param: { name, value },
  });

  it("leaves a marker between the neighbours where the agent removed a step, with the step and its reason on hover", () => {
    const kept = plan.filter((s) => s.step !== "s4");
    const html = render({ ...content, plan: kept }, { marks: { removed: { steps: [gone(plan[3]!, "s3")], params: () => [] } } });
    expect(html.match(/data-agent-removed="/g)).toEqual(['data-agent-removed="']);
    expect(html).toContain('data-agent-removed="s4"');
    expect(html).toContain(`aria-label="${removedNote(gone(plan[3]!, "s3")).replace(/'/g, "&#x27;")}"`);
    expect(removedNote(gone(plan[3]!, "s3"))).toBe(`Removed: heterogeneity(pool=s3). The agent's reason: Shows how far the studies disagree.`);
    expect(html.indexOf("Pools the studies")).toBeLessThan(html.indexOf("data-agent-removed"));
    expect(html.indexOf("data-agent-removed")).toBeLessThan(html.indexOf("Draws each study"));
    expect(html).toContain('aria-label="Set by the agent, in rev 4"');
    expect(html.match(/<li/g)).toHaveLength(6);
  });

  it("puts the marker of a step removed from the front before the first step", () => {
    const html = render({ ...content, plan: plan.slice(1) }, { marks: { removed: { steps: [gone(plan[0]!, undefined)], params: () => [] } } });
    expect(html.indexOf("data-agent-removed")).toBeLessThan(html.indexOf(">1.</span>"));
  });

  it("highlights a step the agent removed a parameter of, and names the parameter in the registry's words on hover", () => {
    const trimmed = plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.filter((p) => p.name !== "tau_squared") } : s));
    const html = render({ ...content, plan: trimmed }, { marks: { removed: { steps: [], params: (key) => (key === "s3" ? [goneParam("tau_squared", "reml")] : []) } } });
    expect(html).toContain('data-agent-step="s3"');
    expect(html.match(/data-agent-step="/g)).toHaveLength(1);
    expect(html).not.toContain("data-agent-param");
    expect(html).toContain("Removed: ");
    expect(html).toContain("restricted maximum likelihood");
    expect(html).not.toContain("Set by the agent.");
  });

  it("shows a removed parameter in Calls as name=value, on its step's name", () => {
    const trimmed = plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.filter((p) => p.name !== "tau_squared") } : s));
    const removed = { steps: [], params: (key: string) => (key === "s3" ? [goneParam("tau_squared", "reml")] : []) };
    expect(stepNote(trimmed, trimmed[2]!, CALLS, undefined, removed.params("s3"), "call")).toContain("Removed: tau_squared=reml.");
    expect(stepNote(trimmed, trimmed[2]!, CALLS, undefined, removed.params("s3"), "call")).not.toContain("Set by the agent.");
  });

  it("draws no marker where the agent removed nothing", () => {
    expect(render(content, { marks: { removed: { steps: [], params: () => [] } } })).not.toContain("data-agent");
  });

  it("shows a previewed proposal's step as the proposal and not as the agent's", () => {
    const html = render(content, { proposed: changedStep, marks: agentSet("s6", {}, by(4, saved as AnalysisSpec)) });
    expect(html).not.toContain('data-agent-step="s6"');
  });

  it("reads a step as its call while the registry loads, and when it cannot be read", () => {
    const html = render(content, {}, []);
    expect(html).toContain('<code class="break-all">effect_sizes(input=input.csv, measure=odds_ratio)</code>');
    expect(html).not.toContain("Pools the studies");
    expect(html.match(/<li/g)).toHaveLength(6);
  });

  it("reads a step as its call where its call or a value is not in the registry", () => {
    const odd = plan.map((s) => (s.step === "s3" ? { ...s, params: s.params.map((p) => (p.name === "method" ? { ...p, value: "bayesian" } : p)) } : s));
    expect(render({ ...content, plan: odd })).toContain("pool(effect_sizes=s1, method=bayesian, tau_squared=reml)");
  });

  it("reads each call from the registry's words, with a closing full stop", () => {
    const html = render(content);
    expect(html).toContain("Works out the odds ratio of each study in input.csv.");
    expect(html).toContain("Sets aside study 2 ");
    expect(html).toContain("because its odds ratio can&#x27;t be computed without the agent&#x27;s agreement to include it.");
    expect(html).toContain("Draws each study&#x27;s odds ratio and the pooled estimate ");
    expect(html).toContain("and saves the plot as plot.svg.");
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
  const param = (name: string) => pool.params.find((p) => p.name === name)!;
  const STEP_WHY = "The agent's reason: Studies differ in dose, so effects are not assumed equal.";

  it("carries the registry's words for the parameter and, after them, the step's reason", () => {
    const after = { ...pool, params: pool.params.map((p) => (p.name === "method" ? { ...p, value: "fixed_effect" } : p)) };
    const planAfter = swap("method", "fixed_effect");
    expect(paramNote(planAfter, after, CALLS, { param: after.params.find((p) => p.name === "method")! })).toBe(`Changed by the agent: treating them as sharing one true effect. ${STEP_WHY}`);
    expect(stepNote(planAfter, after, CALLS, [{ param: after.params.find((p) => p.name === "method")! }])).toContain("Changed by the agent: treating them as sharing one true effect.");
  });

  it("puts the agent's reason for the parameter beside what changed, in place of the step's in Calls", () => {
    const why = "The studies differ in setting, so each is allowed its own true effect.";
    expect(paramNote(plan, pool, CALLS, { param: param("method"), why })).toBe(`Changed by the agent: letting each study have its own true effect, with the variation between studies estimated by restricted maximum likelihood. The agent's reason: ${why}`);
  });

  it("gives the reason of each changed parameter on the step, then the step's", () => {
    const why = "REML is the usual estimate.";
    expect(stepNote(plan, pool, CALLS, [{ param: param("tau_squared"), why }])).toBe(`Changed by the agent: restricted maximum likelihood. The agent's reason for restricted maximum likelihood: ${why} ${STEP_WHY}`);
  });

  it("never falls back to name=value where the registry has words", () => {
    expect(paramNote(plan, pool, CALLS, { param: param("method") })).not.toContain("method=");
  });

  it("shows only what changed for a mark with no reason, and falls back to name=value where the registry has none", () => {
    const bare = { step: "s7", call: "mystery", params: [{ name: "alpha", value: "0.1" }], why: "" };
    expect(paramNote([bare], bare, CALLS, { param: bare.params[0]! })).toBe("Changed by the agent: alpha=0.1.");
    expect(stepNote([bare], bare, CALLS, [{ param: bare.params[0]! }])).toBe("Changed by the agent: alpha=0.1.");
  });

  it("says a step set with no parameter changed was set by the agent, and a step the agent left alone says its reason alone", () => {
    expect(stepNote(plan, pool, CALLS, [])).toBe(`Set by the agent. ${STEP_WHY}`);
    expect(stepNote(plan, pool, CALLS, undefined)).toBe(STEP_WHY);
    expect(stepNote([{ ...pool, why: "" }], { ...pool, why: "" }, CALLS, undefined)).toBeUndefined();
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
    act(() => root!.render(withRegistry(<ModelSteps topicId="t1" view={{ content: { ...draftFor("run-1", "s001"), plan } }} spec={{} as SpecHandle} chat={chat} />)));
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
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const marks = agentSet("s3", { method: by(4, saved as AnalysisSpec) });
    act(() => root!.render(withRegistry(<ModelSteps topicId="t1" view={{ content: { ...draftFor("run-1", "s001"), plan } }} spec={{} as SpecHandle} chat={{ fill: vi.fn(), explain: vi.fn() }} marks={marks} />)));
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
    const marks = agentSet("s6", {}, by(4, saved as AnalysisSpec));
    act(() => root!.render(withRegistry(<ModelSteps topicId="t1" view={{ content: { ...draftFor("run-1", "s001"), plan } }} spec={{} as SpecHandle} chat={chat} marks={marks} />)));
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
