import type { Page } from "@playwright/test";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { stepsFixture } from "../src/features/workbench/model-steps/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

async function open(page: Page, replies?: AgentMessage[][], fixture = stepsFixture()) {
  await serveFake(page, createFake({ fixture, replies }));
  await page.goto("/topics/t1/topic-workbench/as1");
  await expect(page.getByRole("heading", { name: "Model", exact: true })).toBeVisible();
}

const steps = (page: Page) => page.getByRole("region", { name: "Model", exact: true });

const POOL = /^Pools the studies of step 1 into one estimate/;

test("each step reads as a sentence and Calls shows the plan as written", async ({ page }) => {
  await open(page);
  const list = steps(page);
  await expect(list).toContainText("One sentence per step. Hover a step for the agent's reason, and a highlight for what the agent changed. Click a step to ask to change it or have it explained.");
  const items = list.getByRole("listitem");
  await expect(items).toHaveCount(6);
  await expect(items.nth(0)).toContainText("Works out the odds ratio of each study in input.csv.");
  await expect(items.nth(0)).not.toContainText("The studies report counts");
  await expect(page.locator(".mc-tooltip")).toHaveCount(0);
  await expect(items.nth(1)).toContainText("Sets aside study 2 of step 1, because its odds ratio can't be computed without the agent's agreement to include it.");
  await expect(items.nth(2)).toContainText("restricted maximum likelihood");
  await expect(items.nth(4)).toContainText("Draws each study's odds ratio and the pooled estimate of step 3, and saves the plot as plot.svg.");
  await expect(items.nth(5)).toContainText("leave_one_out()");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await list.getByRole("radio", { name: "Calls" }).check({ force: true });
  await expect(items).toHaveCount(0);
  const calls = list.locator("pre");
  await expect(calls).toContainText("s1 = effect_sizes(input=input.csv, measure=odds_ratio)");
  await expect(calls).toContainText("s6 = leave_one_out()");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("hovering or focusing a step says the agent's reason, and nothing explanatory shows before", async ({ page }) => {
  await open(page);
  const first = steps(page).getByRole("button", { name: /^Works out the odds ratio/ });
  await expect(page.locator(".mc-tooltip")).toHaveCount(0);
  await page.mouse.move(1400, 880);
  await first.hover();
  await expect(page.locator(".mc-tooltip")).toHaveText("The agent's reason: The studies report counts, so a ratio puts them on one scale.");
  await page.mouse.move(1400, 880);
  await first.focus();
  await expect(page.locator(".mc-tooltip")).toHaveText("The agent's reason: The studies report counts, so a ratio puts them on one scale.");
});

test("a step opens a popover with two actions and no View code", async ({ page }) => {
  await open(page);
  await steps(page).getByRole("button", { name: POOL }).click();
  const popover = page.getByRole("dialog");
  for (const name of ["Ask to change", "Explain this"]) await expect(popover.getByRole("button", { name })).toBeVisible();
  await expect(popover.getByRole("button", { name: "View code" })).toHaveCount(0);
});

test("Ask to change fills the composer with a sentence naming the step", async ({ page }) => {
  await open(page);
  await steps(page).getByRole("button", { name: "leave_one_out()" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ask to change" }).click();
  await expect(page.getByRole("textbox", { name: "Message the agent" })).toHaveValue(/change step 6, leave_one_out\(\)/);
});

test("Explain this sends the step to the agent, whose answer arrives quoting it", async ({ page }) => {
  await open(page, [
    [
      {
        text: "Random effects lets each study have its own true effect.",
        about: { analysisId: "", step: "", ref: "", quote: "pool(effect_sizes=s1, method=random_effects, tau_squared=reml)" },
      },
    ],
  ]);
  await steps(page).getByRole("button", { name: POOL }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Explain this" }).click();
  const thread = page.getByRole("region", { name: "Stats agent" }).getByRole("log", { name: "Stats agent" });
  await expect(thread).toContainText("pool(effect_sizes=s1, method=random_effects, tau_squared=reml)");
  await expect(thread).toContainText("Random effects lets each study have its own true effect.");
});

test("a step holding a long unbroken token wraps inside its row on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const fixture = stepsFixture();
  fixture.specs[0]!.plan[5]!.call = `leave_one_out_${"x".repeat(120)}`;
  await open(page, undefined, fixture);
  const row = steps(page).getByRole("listitem").nth(5);
  expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});

test("a wrapped line of a sentence starts at the sentence's left edge, not the number's", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page);
  const row = steps(page).getByRole("listitem").nth(2);
  const number = (await row.locator("span").first().boundingBox())!;
  const starts = await row.getByRole("button").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    // A line is the rects whose vertical centres lie within 8px of its first: an inline chip is taller than its text and sits a little lower, yet on the same line.
    const rects = [...range.getClientRects()].map((r) => ({ centre: r.top + r.height / 2, left: r.left })).sort((a, b) => a.centre - b.centre);
    const lines: { centre: number; left: number }[] = [];
    for (const r of rects) {
      const line = lines.find((l) => Math.abs(l.centre - r.centre) < 8);
      if (line) line.left = Math.min(line.left, r.left);
      else lines.push({ ...r });
    }
    return lines.map((l) => l.left);
  });
  expect(starts.length).toBeGreaterThan(1);
  expect(starts[0]).toBeGreaterThanOrEqual(number.x + number.width);
  for (const left of starts) expect(Math.abs(left - starts[0]!)).toBeLessThan(3);
});
