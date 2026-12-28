import { AnalysisFilter_Operator, AnalysisMeasure_Kind, AnalysisSpec_Part, apiPrefix as api, type AnalysisChatMessage_Proposal_Reason } from "@metacensus/library-api";
import type { Page, Request } from "@playwright/test";
import { SUGGESTIONS } from "../src/features/workbench/chat/thread";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { papersOf } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { OTHER_FIELDS, yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const filter = (field: string, value: string) => ({ field, operator: AnalysisFilter_Operator.In, values: [value], acts: [] });

/** The agent proposes the outcome, the measure, the counts and a filter on the setting. */
const proposal = (fixture = yourDataFixture(), outcome = "outcome", setting = "setting", counts: { events: string; total: string } | null = { events: "3", total: "8" }, reasons: AnalysisChatMessage_Proposal_Reason[] = []): AgentMessage => ({
  text: "Reads the responses as the outcome, at a risk ratio.",
  proposal: proposalOver(fixture.specs.filter((s) => s.id === "as2").at(-1)!, {
    selection: {
      outcome: filter(outcome, "response"),
      measure: AnalysisMeasure_Kind.RiskRatio,
      counts: counts ?? undefined,
      filters: [filter(setting, "inpatient")],
    },
  }, reasons),
});

/** Opens as2 with the agent scripted to answer with `script`, and asks for the first. */
async function open(page: Page, script: AgentMessage[] = [proposal()], fixture = yourDataFixture()) {
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: papersOf({}) }) }));
  const fake = createFake({ fixture, replies: script.map((reply) => [reply]) });
  const updates: unknown[] = [];
  const reads: string[] = [];
  page.on("request", (request: Request) => {
    const url = request.url();
    if (request.method() === "PUT" || request.method() === "POST") {
      if (/analysis-spec\/as2$/.test(url)) updates.push(request.postDataJSON());
    } else if (/analysis-spec\/as2\?.*revision=/.test(url)) reads.push(url);
  });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const chat = page.getByRole("region", { name: "Stats agent" });
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
  return { fake, chat, yourData, updates, reads, latest: () => fake.state().specs.filter((s) => s.id === "as2").at(-1)! };
}

/** Asks the agent, and returns its proposal's block. */
async function ask(chat: Awaited<ReturnType<typeof open>>["chat"]) {
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  const block = chat.getByRole("group", { name: "Proposal", exact: true });
  await expect(block.last()).toBeVisible();
  return block;
}

const marks = (yourData: ReturnType<Page["getByRole"]>) => yourData.getByRole("button", { name: "agent, set in rev 4" });

test("using three of four lines sends the proposal's seq once, and marks those three chips, after a reload too", async ({ page }) => {
  const { chat, yourData, updates, latest } = await open(page);
  const block = await ask(chat);
  await block.getByRole("checkbox", { name: /^Counts/ }).uncheck();
  await block.getByRole("button", { name: "Use 3 in my data" }).click();
  await expect(block).toContainText("Used 3 of 4");

  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({ fromProposal: 2 });
  expect(latest().fromProposal).toBe(2);
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
    }
    await expect(marks(yourData)).toHaveCount(3);
    await expect(yourData.locator("[data-part='clause:outcome'] ~ *, li:has([data-part='clause:outcome'])").getByRole("button", { name: "agent, set in rev 4" })).toHaveCount(1);
    await expect(yourData.locator("li:has([data-part='counts'])").getByRole("button", { name: /agent/ })).toHaveCount(0);
    await expect(yourData.locator("li:has([data-part='clause:exposure'])").getByRole("button", { name: /agent/ })).toHaveCount(0);
    await expect(yourData.locator("[data-applied]")).toHaveCount(0);
  }
});

test("hovering or tabbing to a mark names the revision and what the chip was, and pressing it says who used the proposal and what the chip was", async ({ page }) => {
  const { chat, yourData } = await open(page);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 4 in my data" }).click();
  await expect(marks(yourData)).toHaveCount(4);

  const measure = yourData.locator("li:has([data-part='measure'])").getByRole("button", { name: "agent, set in rev 4" });
  await expect(page.locator(".mc-tooltip")).toHaveCount(0);
  await measure.hover();
  await expect(page.locator(".mc-tooltip")).toHaveText("agent, set in rev 4, was Odds ratio");
  await page.mouse.move(1400, 880);
  await measure.focus();
  await expect(page.locator(".mc-tooltip")).toHaveText("agent, set in rev 4, was Odds ratio");
  await measure.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Set by the agent's proposal in rev 4, used by you. Was Odds ratio.");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a mark whose proposal gave a reason shows it beside what changed, after a reload too, and the others show only what changed", async ({ page }) => {
  const why = "The responses are the event the question asks about.";
  const { chat, yourData } = await open(page, [proposal(undefined, "outcome", "setting", undefined, [{ part: AnalysisSpec_Part.Outcome, key: "", param: "", why }])]);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 4 in my data" }).click();
  await expect(marks(yourData)).toHaveCount(4);
  const tooltip = page.locator(".mc-tooltip");
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
      await expect(chat.getByRole("log")).toContainText("Reads the responses as the outcome, at a risk ratio.");
    }
    await expect(marks(yourData)).toHaveCount(4);
    await page.mouse.move(700, 300);
    await yourData.locator("li:has([data-part='clause:outcome'])").getByRole("button", { name: /^agent, set in rev 4/ }).hover();
    await expect(tooltip).toHaveText(`agent, set in rev 4, was toxicity. The agent's reason: ${why}`);
    await page.mouse.move(1400, 880);
    await yourData.locator("li:has([data-part='measure'])").getByRole("button", { name: /^agent, set in rev 4/ }).hover();
    await expect(tooltip).toHaveText("agent, set in rev 4, was Odds ratio");
    await page.mouse.move(1400, 880);
  }
});

test("Ask why closes the popover, sends an Explain this about the chip and pulses it", async ({ page }) => {
  const { chat, yourData } = await open(page);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 4 in my data" }).click();
  const line = yourData.locator("li:has([data-part='clause:outcome'])");
  await line.getByRole("button", { name: "agent, set in rev 4" }).click();
  const sent = page.waitForRequest((request) => request.method() === "POST" && /analysis-spec\/as2\/message$/.test(request.url()));
  await page.getByRole("dialog").getByRole("button", { name: "Ask why" }).click();
  expect((await sent).postDataJSON()).toMatchObject({ text: "Explain this: “response”", about: { quote: "response" } });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(chat.getByRole("log")).toContainText("Explain this: “response”");
  await expect(line).toHaveAttribute("data-wb-pulse", "");
});

test("changing a marked chip removes its mark alone, and keeps it removed after a reload; closing its panel unchanged keeps the mark", async ({ page }) => {
  const { chat, yourData, latest } = await open(page);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 4 in my data" }).click();
  await expect(marks(yourData)).toHaveCount(4);

  await yourData.getByRole("button", { name: /Outcome response/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  expect(latest().revision).toBe(4);
  await expect(marks(yourData)).toHaveCount(4);

  await yourData.getByRole("button", { name: /Outcome response/ }).click();
  await page.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(yourData.getByRole("button", { name: /Outcome response, toxicity/ })).toBeVisible();
  expect(latest().revision).toBe(5);
  await expect(marks(yourData)).toHaveCount(3);
  await page.reload();
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
  await expect(marks(yourData)).toHaveCount(3);
  await expect(yourData.locator("li:has([data-part='clause:outcome'])").getByRole("button", { name: /agent/ })).toHaveCount(0);
});

test("Undo removes every mark the Apply made", async ({ page }) => {
  const { chat, yourData } = await open(page, [proposal(undefined, "outcome", "setting", null)]);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 3 in my data" }).click();
  await expect(marks(yourData)).toHaveCount(3);
  await block.getByRole("button", { name: "Undo" }).click();
  await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
  await expect(yourData.getByRole("button", { name: /agent, set in rev/ })).toHaveCount(0);
});

test("a spec whose conversation holds no proposal makes no read of an earlier revision, and shows no mark", async ({ page }) => {
  const { chat, yourData, reads } = await open(page, [{ text: "Three studies can be pooled." }]);
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  await expect(chat.getByRole("log")).toContainText("Three studies can be pooled.");
  await expect(yourData.getByRole("button", { name: /agent, set in rev/ })).toHaveCount(0);
  expect(reads).toEqual([]);
});

test("a field set from a proposal is marked the same way when the schema names its fields differently", async ({ page }) => {
  const fixture = yourDataFixture(OTHER_FIELDS);
  const { chat, yourData } = await open(page, [proposal(fixture, OTHER_FIELDS.outcome, OTHER_FIELDS.setting)], fixture);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 4 in my data" }).click();
  await expect(marks(yourData)).toHaveCount(4);
});

test("on a narrow screen the mark and its popover pass axe", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { chat, yourData } = await open(page);
  const block = await ask(chat);
  await block.getByRole("button", { name: "Use 4 in my data" }).click();
  await expect(marks(yourData).first()).toBeVisible();
  await marks(yourData).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("the session dot's tooltip trigger is a tab stop", async ({ page }) => {
  const { chat } = await open(page);
  await expect(chat.locator("[data-presence]")).toHaveAttribute("tabindex", "0");
});
