import { AnalysisSpec_Part, type AnalysisChatMessage_Proposal_Reason } from "@metacensus/library-api";
import type { Page, Request } from "@playwright/test";
import { SUGGESTIONS } from "../src/features/workbench/chat/thread";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { stepsFixture } from "../src/features/workbench/model-steps/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

/** The agent changes one parameter of step s3 and nothing else. */
const proposal = (fixture = stepsFixture(), reasons: AnalysisChatMessage_Proposal_Reason[] = []): AgentMessage => {
  const spec = fixture.specs.at(-1)!;
  return {
    text: "Treats the studies as sharing one true effect.",
    proposal: proposalOver(spec, {
      plan: spec.plan.map((step) => (step.step === "s3" ? { ...step, params: step.params.map((p) => (p.name === "method" ? { ...p, value: "fixed_effect" } : p)) } : step)),
    }, reasons),
  };
};

async function open(page: Page, script: AgentMessage[] = [proposal()]) {
  const fake = createFake({ fixture: stepsFixture(), replies: script.map((reply) => [reply]) });
  const reads: string[] = [];
  page.on("request", (request: Request) => {
    if (request.method() === "GET" && /analysis-spec\/as1\?.*revision=/.test(request.url())) reads.push(request.url());
  });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as1");
  const model = page.getByRole("region", { name: "Model", exact: true });
  await expect(model.getByRole("listitem")).toHaveCount(6);
  const chat = page.getByRole("region", { name: "Stats agent" });
  return { fake, chat, model, reads };
}

/** Asks the agent and uses its proposal. */
async function use(chat: Awaited<ReturnType<typeof open>>["chat"]) {
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  const block = chat.getByRole("group", { name: "Proposal", exact: true });
  await expect(block.last()).toBeVisible();
  await block.getByRole("button", { name: /^Use 1/ }).click();
  await expect(block).toContainText("Used 1 of 1");
  return block;
}

const mark = (model: Awaited<ReturnType<typeof open>>["model"]) => model.getByRole("button", { name: /^Set by the agent, in rev \d+$/ });

test("a proposal that changes one parameter highlights that parameter and its step in Readable and Calls, after a reload too", async ({ page }) => {
  const { chat, model } = await open(page);
  await use(chat);
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await expect(model.getByRole("listitem")).toHaveCount(6);
      await expect(chat.getByRole("log")).toContainText("Treats the studies as sharing one true effect.");
    }
    await expect(mark(model)).toHaveCount(1);
    await expect(model.locator("[data-agent-step]")).toHaveCount(1);
    await expect(model.locator("li[data-agent-step='s3']")).toHaveCount(1);
    await expect(model.locator("[data-agent-param]")).toHaveText("treating them as sharing one true effect");
    await model.getByRole("radio", { name: "Calls" }).check({ force: true });
    await expect(model.locator("pre [data-agent-step]")).toHaveCount(1);
    await expect(model.locator("pre [data-agent-param]")).toHaveText("method=fixed_effect");
    await model.getByRole("radio", { name: "Readable" }).check({ force: true });
  }
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a highlight says what the agent changed in the registry's words, then the reason, and only on hover or focus; Calls says the same", async ({ page }) => {
  const { chat, model } = await open(page);
  await use(chat);
  const tooltip = page.locator(".mc-tooltip");
  await expect(tooltip).toHaveCount(0);
  const note = "Changed by the agent: treating them as sharing one true effect. The agent's reason: Studies differ in dose, so effects are not assumed equal.";
  await model.getByRole("button", { name: /^Pools the studies/ }).hover();
  await expect(tooltip).toHaveText(note);
  await page.mouse.move(1400, 880);
  await model.getByRole("radio", { name: "Calls" }).check({ force: true });
  await expect(tooltip).toHaveCount(0);
  await model.locator("pre [data-agent-param]").hover();
  await expect(tooltip).toHaveText(note);
  await page.mouse.move(1400, 880);
  const marked = model.locator("pre [data-agent-step] > [role='group']").first();
  // The tooltip makes its trigger a tab stop.
  await expect(marked).toHaveAttribute("tabindex", "0");
  await marked.focus();
  await expect(tooltip).toHaveText(note);
});

test("a parameter's reason from the proposal shows beside what changed, after a reload too, and the step's own reason still follows", async ({ page }) => {
  const why = "The studies share one setting, so one true effect is enough.";
  const { chat, model } = await open(page, [proposal(stepsFixture(), [{ part: AnalysisSpec_Part.Step, key: "s3", param: "method", why }])]);
  await use(chat);
  const tooltip = page.locator(".mc-tooltip");
  const note = `Changed by the agent: treating them as sharing one true effect. The agent's reason for treating them as sharing one true effect: ${why} The agent's reason: Studies differ in dose, so effects are not assumed equal.`;
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await expect(model.getByRole("listitem")).toHaveCount(6);
      await expect(chat.getByRole("log")).toContainText("Treats the studies as sharing one true effect.");
    }
    await expect(mark(model)).toHaveCount(1);
    await page.mouse.move(700, 300);
    await model.getByRole("button", { name: /^Pools the studies/ }).hover();
    await expect(tooltip).toHaveText(note);
    await page.mouse.move(1400, 880);
  }
});

test("hovering the heading mark reads Set by the agent with the revision, and Ask why sends an Explain this about the model", async ({ page }) => {
  const { chat, model } = await open(page);
  await use(chat);
  await mark(model).hover();
  await expect(page.locator(".mc-tooltip")).toHaveText(/^Set by the agent, in rev \d+$/);
  await mark(model).click();
  await expect(page.getByRole("dialog")).toContainText("Set by the agent's proposal in rev");
  const sent = page.waitForRequest((request) => request.method() === "POST" && /analysis-spec\/as1\/message$/.test(request.url()));
  await page.getByRole("dialog").getByRole("button", { name: "Ask why" }).click();
  expect((await sent).postDataJSON()).toMatchObject({ text: expect.stringContaining("Explain this") });
  await expect(chat.getByRole("log")).toContainText("Explain this");
});

test("Undo removes every highlight and the heading mark", async ({ page }) => {
  const { chat, model } = await open(page);
  const block = await use(chat);
  await expect(model.locator("[data-agent-param]")).toHaveCount(1);
  await block.getByRole("button", { name: "Undo" }).click();
  await expect(model.locator("[data-agent-step]")).toHaveCount(0);
  await expect(model.locator("[data-agent-param]")).toHaveCount(0);
  await expect(mark(model)).toHaveCount(0);
  await page.reload();
  await expect(model.getByRole("listitem")).toHaveCount(6);
  await expect(mark(model)).toHaveCount(0);
});

test("a spec whose conversation holds no proposal makes no read of an earlier revision, and shows no mark", async ({ page }) => {
  const { chat, model, reads } = await open(page, [{ text: "Three studies can be pooled." }]);
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  await expect(chat.getByRole("log")).toContainText("Three studies can be pooled.");
  await expect(mark(model)).toHaveCount(0);
  await expect(model.locator("[data-agent-step]")).toHaveCount(0);
  expect(reads).toEqual([]);
});

/** The agent drops step s4 and the tau_squared parameter of step s3. */
const removal = (): AgentMessage => {
  const spec = stepsFixture().specs.at(-1)!;
  return {
    text: "Drops the heterogeneity step and the variance estimator.",
    proposal: proposalOver(spec, {
      plan: spec.plan.filter((step) => step.step !== "s4").map((step) => (step.step === "s3" ? { ...step, params: step.params.filter((p) => p.name !== "tau_squared") } : step)),
    }),
  };
};

async function useRemoval(page: Page) {
  const { chat, model } = await open(page, [removal()]);
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  const block = chat.getByRole("group", { name: "Proposal", exact: true });
  await expect(block.last()).toBeVisible();
  await block.getByRole("button", { name: /^Use \d+/ }).click();
  await expect(block).toContainText("Used");
  await expect(model.getByRole("listitem")).toHaveCount(6);
  return { chat, model, block };
}

test("a removed step leaves a marker where it was, with the step and its reason on hover, after a reload too", async ({ page }) => {
  const { chat, model } = await useRemoval(page);
  const tooltip = page.locator(".mc-tooltip");
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await expect(model.locator("[data-agent-removed]")).toHaveCount(1);
      await expect(chat.getByRole("log")).toContainText("Drops the heterogeneity step");
    }
    const marker = model.locator("[data-agent-removed='s4']");
    await expect(marker).toHaveCount(1);
    await expect(model.getByRole("listitem")).toHaveCount(6);
    // Between its neighbours: after the pooling step, before the forest plot.
    const order = await model.getByRole("listitem").evaluateAll((items) => items.map((li) => (li.querySelector("[data-agent-removed]") ? "marker" : (li.textContent ?? "").slice(0, 8))));
    expect(order.indexOf("marker")).toBe(3);
    await page.mouse.move(1400, 880);
    await marker.hover();
    await expect(tooltip).toContainText("Removed: heterogeneity(pool=s3).");
    await expect(tooltip).toContainText("Shows how far the studies disagree.");
    await page.mouse.move(1400, 880);
  }
  // Axe reads a tooltip still closing as a page of violations.
  await expect(tooltip).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a step the agent removed a parameter of is highlighted, and its hover names the parameter in words, and in Calls as name=value", async ({ page }) => {
  const { model } = await useRemoval(page);
  const tooltip = page.locator(".mc-tooltip");
  await expect(model.locator("li[data-agent-step='s3']")).toHaveCount(1);
  await expect(model.locator("[data-agent-param]")).toHaveCount(0);
  await model.getByRole("button", { name: /^Pools the studies/ }).hover();
  await expect(tooltip).toContainText("Removed: ");
  await page.mouse.move(1400, 880);
  await model.getByRole("radio", { name: "Calls" }).check({ force: true });
  await model.locator("pre [data-agent-step='s3'] > [role='group']").first().hover();
  await expect(tooltip).toContainText("Removed: tau_squared=reml.");
  await expect(model.locator("pre [data-agent-removed='s4']")).toHaveCount(1);
});

test("Undo, a later write by the member, clears both the marker and the highlight, after a reload too", async ({ page }) => {
  const { model, block } = await useRemoval(page);
  await block.getByRole("button", { name: "Undo" }).click();
  await expect(model.locator("[data-agent-removed]")).toHaveCount(0);
  await expect(model.locator("[data-agent-step]")).toHaveCount(0);
  await page.reload();
  await expect(model.getByRole("listitem")).toHaveCount(6);
  await expect(model.locator("[data-agent-removed]")).toHaveCount(0);
  await expect(model.locator("[data-agent-step]")).toHaveCount(0);
});
