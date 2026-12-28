import { AnalysisFilter_Operator, AnalysisMeasure_Kind, apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { SUGGESTIONS } from "../src/features/workbench/chat/thread";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { papersOf } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const EFFECT = "Keeps all three studies poolable; leaves none out.";
const AS2 = yourDataFixture().specs.filter((s) => s.id === "as2").at(-1)!;
const MEASURE: AgentMessage = {
  text: EFFECT,
  proposal: proposalOver(AS2, { selection: { measure: AnalysisMeasure_Kind.RiskRatio, includeDerived: true } }),
};
const STEP: AgentMessage = {
  text: "Pools the same three studies; leaves none out.",
  proposal: proposalOver(AS2, { plan: [{ step: "s1", call: "pool", params: [{ name: "method", value: "fixed_effect" }], why: "The studies agree." }] }),
};

const MODEL: AgentMessage = {
  text: "Pools the same three studies, then checks the heterogeneity.",
  proposal: proposalOver(AS2, {
    plan: [
      { step: "s1", call: "pool", params: [{ name: "method", value: "fixed_effect" }], why: "The studies agree." },
      { step: "s2", call: "heterogeneity", params: [{ name: "input", value: "s1" }], why: "To confirm it." },
    ],
  }),
};

/** Opens as2 with the agent scripted to answer each message with one proposal, and asks for the first. */
async function open(page: Page, script: AgentMessage[] = [MEASURE], fixture = yourDataFixture(), titles: Record<string, string> = {}) {
  // The result in view names its studies' papers.
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf(titles) }) }));
  const fake = createFake({ fixture, replies: script.map((reply) => [reply]) });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const chat = page.getByRole("region", { name: "Stats agent" });
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  const block = chat.getByRole("group", { name: "Proposal", exact: true });
  await expect(block.last()).toBeVisible();
  return { fake, chat, block, yourData, latest: () => fake.state().specs.filter((s) => s.id === "as2").at(-1)! };
}

/** Moves the pointer off the chat and blurs the block. */
const away = async (page: Page) => {
  await page.getByRole("heading", { name: "Risk by dose", level: 1 }).click();
  await page.mouse.move(1400, 880);
};

test("an agent reply holding a list renders as a list in the thread", async ({ page }) => {
  const fake = createFake({ replies: [[{ text: "Pool these:\n\n- Arm A\n- Arm B\n\n**Group 1** is the reference." }]] });
  await serveFake(page, fake);
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }));
  await page.goto("/topics/t1/topic-workbench/as2");
  const chat = page.getByRole("region", { name: "Stats agent" });
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  const thread = chat.getByRole("log", { name: "Stats agent" });
  await expect(thread.getByRole("listitem")).toHaveText(["Arm A", "Arm B"]);
  await expect(thread.locator("strong")).toHaveText("Group 1");
});

test("a proposal titles its changes, ticks each, states its effect and offers Use in my data, Preview and Dismiss", async ({ page }) => {
  const { block, yourData } = await open(page);
  const group = block.getByRole("group", { name: "Proposal · 2 changes" });
  await expect(group.getByRole("checkbox")).toHaveCount(2);
  await expect(group.getByRole("checkbox", { name: "Measure Risk ratio now Odds ratio" })).toBeChecked();
  await expect(group.getByRole("checkbox", { name: /^Values Reported and derived/ })).toBeChecked();
  await expect(group).toContainText(EFFECT);
  await expect(group.getByRole("button", { name: "Preview" })).toHaveAttribute("aria-pressed", "false");
  await expect(group.getByRole("button", { name: "Dismiss" })).toBeVisible();
  await expect(group.getByRole("button", { name: "Use 2 in my data" })).toBeVisible();
  await expect(group.getByRole("button", { name: "Apply and run" })).toHaveCount(0);

  await away(page);
  await expect(yourData.getByRole("img", { name: "A proposal is pending" })).toHaveCount(2);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("hovering a proposal previews it and dims the rest of the canvas; leaving restores it", async ({ page }) => {
  const { block, yourData } = await open(page);
  await away(page);
  const steps = page.getByRole("region", { name: "Model", exact: true });

  await block.hover();
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
  await expect(yourData).toContainText("was Odds ratio");
  await expect(yourData).toContainText("was Reported");
  await expect(yourData.getByRole("img", { name: "A proposal is pending" })).toHaveCount(0);
  await expect(steps).toHaveCSS("opacity", "0.45");
  const studies = page.getByRole("region", { name: "Studies" });
  await expect(studies.locator("p[data-proposed]")).toHaveCSS("opacity", "1");
  // The fixture holds no studies, so there is no table to dim: the section's heading stands for what sits beside the lit line.
  await expect(studies.getByRole("heading", { name: "Studies" })).toHaveCSS("opacity", "0.45");

  await page.mouse.move(1400, 880);
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
  await expect(steps).toHaveCSS("opacity", "1");
});

test("the Preview toggle pins the preview until it is pressed again, and an unticked line is left out of it", async ({ page }) => {
  const { block, yourData } = await open(page);
  const preview = block.getByRole("button", { name: "Preview" });
  await block.getByRole("checkbox", { name: /^Values Reported and derived/ }).click();
  await preview.click();
  await expect(preview).toHaveAttribute("aria-pressed", "true");

  await page.mouse.move(1400, 880);
  await page.getByRole("heading", { name: "Risk by dose", level: 1 }).click();
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
  await expect(yourData.getByRole("button", { name: /Values Reported$/ })).toBeVisible();
  await expect(yourData).not.toContainText("was Reported");

  await preview.click();
  await expect(preview).toHaveAttribute("aria-pressed", "false");
  await away(page);
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
});

test("Apply writes the ticked changes as a new revision and folds to Undo, which writes the last one back", async ({ page }) => {
  const { block, yourData, latest } = await open(page);
  await block.getByRole("checkbox", { name: /^Values Reported and derived/ }).click();
  await block.getByRole("button", { name: "Use 1 in my data" }).click();

  await expect(block).toContainText("Used 1 of 2 in your data");
  await expect(block).toContainText("rev 4 · Values Reported and derived left out");
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
  expect(latest().revision).toBe(4);
  expect(latest().selection?.measure).toBe(AnalysisMeasure_Kind.RiskRatio);
  expect(latest().selection?.includeDerived).toBe(false);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await block.getByRole("button", { name: "Undo" }).click();
  await away(page);
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
  expect(latest().revision).toBe(5);
  expect(latest().selection?.measure).toBe(AnalysisMeasure_Kind.OddsRatio);
  await expect(block.getByRole("group", { name: "Proposal · 2 changes" })).toBeVisible();
});

test("Undo after a proposal that set Counts and Tally on an unset spec leaves both unset", async ({ page }) => {
  const counted: AgentMessage = {
    text: EFFECT,
    proposal: proposalOver(AS2, { selection: { counts: { events: "cases", total: "n" }, tally: "cases" } }),
  };
  const { block, latest } = await open(page, [counted], yourDataFixture(undefined, ["cases", "n"]));
  expect(latest().selection?.counts).toBeUndefined();
  await block.getByRole("button", { name: "Use 2" }).click();
  await expect(block.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(latest().selection?.counts).toEqual({ events: "cases", total: "n" });
  expect(latest().selection?.tally).toBe("cases");

  await block.getByRole("button", { name: "Undo" }).click();
  await expect(block.getByRole("group", { name: /^Proposal/ })).toBeVisible();
  expect(latest().selection?.counts).toBeUndefined();
  expect(latest().selection?.tally).toBe("");
});

test("Dismiss folds the proposal and clears its dots; Restore brings it back", async ({ page }) => {
  const { block, yourData } = await open(page);
  await block.getByRole("button", { name: "Dismiss" }).click();
  await expect(block).toContainText("Proposal dismissed");
  await away(page);
  await expect(yourData.getByRole("img", { name: "A proposal is pending" })).toHaveCount(0);

  await block.getByRole("button", { name: "Restore" }).click();
  await expect(block.getByRole("group", { name: "Proposal · 2 changes" })).toBeVisible();
  await away(page);
  await expect(yourData.getByRole("img", { name: "A proposal is pending" })).toHaveCount(2);
});

test("a newer proposal supersedes the older, and only the newer previews", async ({ page }) => {
  const { chat, block, yourData } = await open(page, [MEASURE, STEP]);
  await chat.getByRole("textbox", { name: "Message the agent" }).fill("And the model?");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(block).toHaveCount(2);

  await expect(block.first()).toContainText("Superseded by a newer proposal.");
  await expect(block.first().getByRole("button")).toHaveCount(0);
  await block.first().hover();
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();

  const steps = page.getByRole("region", { name: "Model", exact: true });
  await block.last().hover();
  await expect(steps.locator("li[data-proposed]")).toHaveCount(1);
  await expect(steps).toContainText("pool(method=fixed_effect)");
  await expect(yourData).toHaveCSS("opacity", "0.45");
});

test("Undo stands only while the revision the Apply wrote is the latest", async ({ page }) => {
  const { block, yourData, latest } = await open(page);
  await block.getByRole("button", { name: "Use 2 in my data" }).click();
  await expect(block.getByRole("button", { name: "Undo" })).toBeVisible();

  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(yourData.getByRole("button", { name: /Outcome toxicity, response/ })).toBeVisible();
  expect(latest().revision).toBe(5);
  await expect(block).toContainText("Used 2 of 2 in your data");
  await expect(block.getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("a proposal's steps are one Model line, ticked and dropped together", async ({ page }) => {
  const { block } = await open(page, [MODEL]);
  const group = block.getByRole("group", { name: "Proposal · 1 change" });
  await expect(group.getByRole("checkbox")).toHaveCount(1);
  await expect(group.getByRole("checkbox", { name: /Model/ })).toBeChecked();
  await expect(group).toContainText("pool(method=fixed_effect), heterogeneity(input=s1)");
  await group.getByRole("checkbox", { name: /Model/ }).uncheck();
  await expect(group.getByRole("button", { name: /^Use|Apply/ })).toBeDisabled();
  await group.getByRole("checkbox", { name: /Model/ }).check();
  await group.getByRole("button", { name: /^Use 1/ }).click();
  await expect(block).toContainText("Used 1 of 1");
});

test("a previewed step takes the agent fill with one pulse of its ring, and the rest dims over 120ms", async ({ page }) => {
  const { block, yourData } = await open(page, [STEP]);
  await block.hover();
  const step = page.getByRole("region", { name: "Model", exact: true }).locator("li[data-proposed]");
  await expect(step).toHaveCSS("animation-name", "wb-ring");
  await expect(step).toHaveCSS("animation-iteration-count", "1");
  await expect(yourData).toHaveCSS("opacity", "0.45");
  await expect(yourData).toHaveCSS("transition-duration", "0.12s");
});

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("a previewed step keeps its fill without the pulse, and a use does not animate", async ({ page }) => {
    const { block, yourData } = await open(page, [STEP, MEASURE]);
    await block.hover();
    const step = page.getByRole("region", { name: "Model", exact: true }).locator("li[data-proposed]");
    await expect(step).toHaveCSS("outline-style", "solid");
    await expect(step).toHaveCSS("animation-name", "none");

    const chat = page.getByRole("region", { name: "Stats agent" });
    await chat.getByRole("textbox", { name: "Message the agent" }).fill("And the measure?");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(block).toHaveCount(2);
    await block.last().getByRole("button", { name: "Use 2 in my data" }).click();
    await expect(yourData.locator("[data-applied]")).toHaveCount(0);
    await expect(yourData.getByRole("button", { name: "agent, set in rev 4" })).toHaveCount(2);
  });
});

test("tabbing to a proposal previews it, Escape unpins it, and Enter on a tick applies it", async ({ page }) => {
  const { chat, block, yourData, latest } = await open(page);
  await away(page);
  const composer = chat.getByRole("textbox", { name: "Message the agent" });

  await composer.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(block.getByRole("button", { name: "Dismiss" })).toBeFocused();
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();

  await composer.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+Tab");
  const group = block.getByRole("group", { name: "Proposal · 2 changes" });
  await expect(group.getByRole("checkbox").first()).toBeFocused();
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(block).toContainText("Used 2 of 2 in your data");
  expect(latest().selection?.includeDerived).toBe(true);
});

test("hovering a proposal that widens a filter counts the rows and papers it keeps, beside the saved count, naming the paper it adds", async ({ page }) => {
  const setting = (values: string[]) => ({ field: "setting", operator: AnalysisFilter_Operator.In, values, acts: [] });
  const fixture = yourDataFixture();
  fixture.specs = fixture.specs.map((spec) =>
    spec.id === "as2" ? { ...spec, selection: { ...spec.selection!, filters: [setting(["inpatient"])] } } : spec,
  );
  const base = fixture.specs.filter((s) => s.id === "as2").at(-1)!;
  const widen: AgentMessage = {
    text: "Keeps the outpatient studies too.",
    proposal: proposalOver(base, { selection: { filters: [setting(["inpatient", "outpatient"])] } }),
  };
  const { block } = await open(page, [widen], fixture, { "paper-1": "Nadir toxicity", "paper-2": "Outpatient cohort", "paper-3": "Registry follow-up" });
  await away(page);
  const line = page.getByRole("region", { name: "Studies" }).locator("p[data-proposed]");
  await expect(line).toHaveCount(0);

  await block.hover();
  await expect(line).toContainText("4 rows from 3 papers");
  await expect(line).toContainText("was 3 rows from 2 papers");
  await expect(line).toContainText(/Adds .*Outpatient cohort/);
  await expect(line).not.toContainText("Can be pooled");
  await expect(line).toHaveCSS("opacity", "1");
  // The rest of the canvas is dimmed by design, so the lit line and the proposal are what axe reads.
  expect((await axe(page).include('[data-wb-canvas] p[data-proposed]').include('[aria-label="Stats agent"]').analyze()).violations).toEqual([]);

  await block.getByRole("checkbox").click();
  await expect(line).toContainText("3 rows from 2 papers, unchanged");
  await expect(line).not.toContainText("Adds");
});
