import type { Page } from "@playwright/test";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { servePapers } from "../src/features/workbench/fake/papers";
import { serveFake } from "../src/features/workbench/fake/serve";
import { PAPERS, PASSAGE, TABLE, sourcedFixture } from "../src/features/workbench/sources/fixtures";
import { NAMES, SPEC } from "../src/features/workbench/studies/fixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const STUDY = `${NAMES.p1}, Odds ratio`;
const ESTIMATE = "1.80 (95% CI 1.10 to 2.90)";
const WHERE = `Table ${TABLE.ref}, ${TABLE.at}`;

/** Opens the run exploration, its agent answering each message with `script`'s next replies. */
async function open(page: Page, replies: AgentMessage[][] = []) {
  await servePapers(page, PAPERS);
  await serveFake(page, createFake({ fixture: sourcedFixture(), replies }));
  await page.goto(`/topics/t1/topic-workbench/${SPEC}`);
  const canvas = page.getByRole("region", { name: "Canvas" });
  const result = canvas.getByRole("region", { name: "Result", exact: true });
  await expect(result.getByRole("group", { name: "Forest plot" })).toBeVisible();
  return { canvas, result, chat: page.getByRole("complementary", { name: "Stats agent" }) };
}

const explained = (quote: string): AgentMessage[] => [
  { text: "The runner rebuilt it from the row the paper prints.", about: { analysisId: "", step: "", ref: "", quote } },
];

test("the headline opens its source: pooled from the studies, printed nowhere, and explained on asking", async ({ page }) => {
  const { result } = await open(page);

  await result.getByRole("button", { name: "Odds ratio 1.80, 95% CI 1.30 to 2.40" }).click();
  const popover = page.getByRole("dialog");
  await expect(popover.getByText("Pooled by step s1 from 3 studies")).toBeVisible();
  await expect(popover.getByText("No paper prints it: the runner computed it from the studies.")).toBeVisible();
  await expect(popover.getByRole("button", { name: "Open passage" })).toHaveCount(0);
  await expect(popover.getByRole("button", { name: "Explain this" })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a forest plot row's estimate opens its source, and Open passage its PDF with the passage marked", async ({ page }) => {
  const { result } = await open(page);

  const estimate = result.getByRole("button", { name: "1.80 (1.10 to 2.90)" });
  await estimate.click();
  const popover = page.getByRole("dialog");
  await expect(popover.getByText(`Odds ratio · ${NAMES.p1}`)).toBeVisible();
  await expect(popover.getByText(ESTIMATE)).toBeVisible();
  await expect(popover.getByText("Rebuilt by step s0 from the row's effect size")).toBeVisible();
  await expect(popover.getByText(PASSAGE)).toBeVisible();
  await expect(popover.getByText(WHERE)).toBeVisible();
  const anchored = [(await estimate.boundingBox())!, (await popover.boundingBox())!];
  const [at, panel] = anchored as [NonNullable<(typeof anchored)[0]>, NonNullable<(typeof anchored)[1]>];
  expect(Math.min(Math.abs(panel.y - (at.y + at.height)), Math.abs(panel.y + panel.height - at.y))).toBeLessThan(24);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await popover.getByRole("button", { name: "Open passage" }).click();
  const focus = page.getByRole("dialog", { name: `${NAMES.p1} › ${WHERE}` });
  await expect(focus).toBeVisible();
  await expect(estimate).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("Rebuilt by step s0")).toHaveCount(0);
  const crumbs = focus.getByRole("heading", { name: `${NAMES.p1} › ${WHERE}` });
  await expect(crumbs.getByRole("button", { name: NAMES.p1 })).toBeVisible();
  await expect(crumbs.getByText(WHERE)).toBeVisible();
  await expect(focus.getByRole("img", { name: `${WHERE}: ${PASSAGE}` })).toBeVisible();
  const box = (await focus.boundingBox())!;
  expect([box.width, box.height <= 640]).toEqual([960, true]);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(focus).toHaveCount(0);
  await expect(estimate).toBeFocused();
});

test("a study row's quote opens its cell's source, and Explain this answers in the chat quoting it with one pulse", async ({ page }) => {
  const { canvas, chat } = await open(page, [explained("1.8")]);

  await canvas.getByRole("button", { name: "Show studies" }).click();
  await canvas.getByRole("button", { name: "1.8 (95% CI 1.1–2.9)" }).click();
  await expect(page.getByRole("dialog").getByText(`effect size · ${NAMES.p1}`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await canvas.getByRole("button", { name: `Expand ${NAMES.p1}` }).click();
  const quote = canvas.getByRole("region", { name: `Data drawn from ${NAMES.p1}` }).getByRole("button", { name: new RegExp(PASSAGE.slice(0, 20)) });
  await quote.click();
  const popover = page.getByRole("dialog");
  await expect(popover.getByText("Printed in the paper")).toBeVisible();
  await popover.getByRole("button", { name: "Explain this" }).click();

  await expect(popover).toHaveCount(0);
  const sourced = canvas.locator(`[data-wb-element="${NAMES.p1}, effect size"][data-wb-pulse]`);
  await expect(sourced).toHaveCount(1);
  expect(await sourced.evaluate((el) => el.getAnimations().length)).toBe(1);
  await expect(chat.getByText("Explain this: “1.8”")).toBeVisible();
  await expect(chat.getByRole("blockquote")).toContainText("1.8");
  await expect(chat.getByText("The runner rebuilt it from the row the paper prints.")).toBeVisible();
});

test("Explain this on the headline sends the analysis, step and ref it asks about, and on a cell its row and field", async ({ page }) => {
  const { canvas, result } = await open(page);
  const sent = () => page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname.endsWith("/message"));

  await result.getByRole("button", { name: "Odds ratio 1.80, 95% CI 1.30 to 2.40" }).click();
  let request = sent();
  await page.getByRole("dialog").getByRole("button", { name: "Explain this" }).click();
  expect((await request).postDataJSON().about).toMatchObject({ analysisId: "an-sourced", step: "s1", ref: "s1/estimate", quote: "1.80 (95% CI 1.30 to 2.40)" });

  await canvas.getByRole("button", { name: "Show studies" }).click();
  await canvas.getByRole("button", { name: `Expand ${NAMES.p1}` }).click();
  await canvas.getByRole("region", { name: `Data drawn from ${NAMES.p1}` }).getByRole("button", { name: new RegExp(PASSAGE.slice(0, 20)) }).click();
  request = sent();
  await page.getByRole("dialog").getByRole("button", { name: "Explain this" }).click();
  expect((await request).postDataJSON().about.cell).toEqual({ rowId: expect.any(String), field: expect.any(String) });
});

test("? on a focused value sends it to the chat, which opens to answer, and holds still under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { result, chat } = await open(page, [explained(ESTIMATE)]);

  await chat.getByRole("button", { name: "Fold Stats agent" }).click();
  await chat.getByRole("textbox", { name: "Message the agent" }).waitFor({ state: "detached" });
  await result.getByRole("button", { name: "1.80 (1.10 to 2.90)" }).focus();
  await page.keyboard.press("?");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(chat.getByText(`Explain this: “${ESTIMATE}”`)).toBeVisible();
  await expect(chat.getByRole("blockquote")).toContainText(ESTIMATE);
  const sourced = result.locator(`[data-wb-element="${STUDY}"]`).first();
  await expect(sourced).toHaveAttribute("data-wb-pulse", "");
  expect(await sourced.evaluate((el) => el.getAnimations().length)).toBe(0);

  await chat.getByRole("textbox", { name: "Message the agent" }).pressSequentially("Why?");
  await expect(chat.getByRole("textbox", { name: "Message the agent" })).toHaveValue("Why?");
  await expect(chat.getByText("Explain this:", { exact: false })).toHaveCount(1);
});

test("? typed in a field inside the canvas stays in the field", async ({ page }) => {
  const { canvas, chat } = await open(page);

  await canvas.getByRole("button", { name: "Show studies" }).click();
  const filter = canvas.getByRole("searchbox", { name: "Filter rows" });
  await filter.pressSequentially("?");
  await expect(filter).toHaveValue("?");
  await expect(chat.getByText("Explain this:", { exact: false })).toHaveCount(0);
});
