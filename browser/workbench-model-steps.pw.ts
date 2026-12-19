import type { Page } from "@playwright/test";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { stepsFixture } from "../src/features/workbench/model-steps/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

async function open(page: Page, replies?: AgentMessage[][]) {
  await serveFake(page, createFake({ fixture: stepsFixture(), replies }));
  await page.goto("/topics/t1/topic-workbench/as1");
  await expect(page.getByRole("heading", { name: "Agent's model" })).toBeVisible();
}

const steps = (page: Page) => page.getByRole("region", { name: "Agent's model" });

test("each step reads as its call, numbered in plan order, under the caption", async ({ page }) => {
  await open(page);
  const list = steps(page);
  await expect(list).toContainText("Steps the agent chose. Click a step for why; ask to change it.");
  const items = list.getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("pool(method=random_effects)");
  await expect(items.nth(1)).toContainText("leave_one_out()");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a step opens a popover with its why and three actions", async ({ page }) => {
  await open(page);
  await steps(page).getByRole("button", { name: "pool(method=random_effects)" }).click();
  const popover = page.getByRole("dialog");
  await expect(popover).toContainText("Studies differ in dose, so effects are not assumed equal.");
  for (const name of ["Ask to change", "View code", "Explain this"]) await expect(popover.getByRole("button", { name })).toBeVisible();
});

test("Ask to change fills the composer with a sentence naming the step", async ({ page }) => {
  await open(page);
  await steps(page).getByRole("button", { name: "leave_one_out()" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ask to change" }).click();
  await expect(page.getByRole("textbox", { name: "Message the agent" })).toHaveValue(/change step 2, leave_one_out\(\)/);
});

test("View code opens a drawer with the call and its parameters", async ({ page }) => {
  await open(page);
  await steps(page).getByRole("button", { name: "pool(method=random_effects)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "View code" }).click();
  const drawer = page.getByRole("dialog", { name: "Step 1" });
  await expect(drawer).toContainText("method=random_effects");
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(steps(page).getByRole("button", { name: "pool(method=random_effects)" })).toBeFocused();
});

test("Explain this sends the step to the agent, whose answer arrives quoting it", async ({ page }) => {
  await open(page, [
    [
      {
        text: "Random effects lets each study have its own true effect.",
        about: { analysisId: "", step: "", ref: "", quote: "pool(method=random_effects)" },
      },
    ],
  ]);
  await steps(page).getByRole("button", { name: "pool(method=random_effects)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Explain this" }).click();
  const thread = page.getByRole("complementary", { name: "Stats agent" }).getByRole("list", { name: "Thread" });
  await expect(thread).toContainText("pool(method=random_effects)");
  await expect(thread).toContainText("Random effects lets each study have its own true effect.");
});
