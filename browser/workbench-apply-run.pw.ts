import { AnalysisMeasure_Kind, apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { CONFIRM_THEN_RUN, CONFIRMED_AND_RUNNING } from "../src/features/workbench/proposals/useProposals";
import { studiesFixture } from "../src/features/workbench/studies/fixtures";
import { SPEC, computedCountsFixture } from "../src/features/workbench/your-data/computedFixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

/** The exploration pooling from stated counts, which Run can run. */
const counted = () => computedCountsFixture({ mode: "stated" });
const SPEC_1 = counted().specs.filter((s) => s.id === SPEC).at(-1)!;
const PLAN = [{ step: "s1", call: "pool", params: [{ name: "method", value: "fixed_effect" }], why: "The studies agree." }];
const STEP: AgentMessage = { text: "Pools the same three studies; leaves none out.", proposal: proposalOver(SPEC_1, { plan: PLAN }) };
const STEP_AND_MEASURE: AgentMessage = {
  ...STEP,
  proposal: proposalOver(SPEC_1, { plan: PLAN, selection: { measure: AnalysisMeasure_Kind.RiskRatio } }),
};

/** Opens the fixture's exploration in Python with the agent scripted to answer with `reply`; with `confirmed`, the member confirms the studies first. */
async function open(page: Page, reply: AgentMessage, confirmed: boolean, fixture = counted()) {
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }));
  const fake = createFake({ fixture, replies: [[reply]] });
  const id = fixture.specs.at(-1)!.id;
  await serveFake(page, fake);
  await page.goto(`/topics/t1/topic-workbench/${id}?sandbox=python`);
  const canvas = page.getByRole("region", { name: "Canvas" });
  const studies = canvas.getByRole("region", { name: "Studies" });
  if (confirmed) {
    await studies.getByRole("button", { name: "Confirm 3 studies as inputs" }).click();
    await expect(studies).toContainText("confirmed · rev 1");
  }
  const chat = page.getByRole("complementary", { name: "Stats agent" });
  await chat.getByRole("list", { name: "Suggestions" }).getByRole("button").first().click();
  const block = chat.getByRole("listitem", { name: "Proposal" });
  await expect(block).toBeVisible();
  return { fake, canvas, studies, block, latest: () => fake.state().specs.filter((s) => s.id === id).at(-1)! };
}

test("a proposal to the model over a confirmed revision applies, confirms and runs in one click", async ({ page }) => {
  const { fake, canvas, studies, block, latest } = await open(page, STEP, true);
  const shelf = canvas.getByRole("tablist", { name: "Results" });
  await canvas.getByRole("button", { name: "Run", exact: true }).click();
  await expect(shelf.getByRole("tab", { name: /Result 1/ })).toContainText("Running");
  fake.finish("Complete");
  await expect(shelf.getByRole("tab", { name: /Result 1/ })).toContainText("OR 1.80 (1.30–2.40)");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await block.getByRole("button", { name: "Apply and run" }).click();
  await expect(block).toContainText("Applied 1 change");
  await expect(block).toContainText(CONFIRMED_AND_RUNNING);
  expect(latest().revision).toBe(2);
  expect(latest().plan[0]?.params[0]?.value).toBe("fixed_effect");
  expect(latest().confirmation?.revision).toBe(2);
  expect(fake.state().analyses.map((a) => [a.specRevision, a.sandbox])).toEqual([
    [1, "StatsPython"],
    [2, "StatsPython"],
  ]);
  await expect(studies).toContainText("confirmed · rev 2");

  // As a manual Run's: the new tab runs with its progress, and the result in view stays until it ends.
  await expect(shelf.getByRole("tab", { name: /Result 2/ })).toContainText("Running");
  // Its run block follows the proposal in the chat, running at rev 2.
  const chat = page.getByRole("complementary", { name: "Stats agent" });
  await expect(chat.getByRole("listitem", { name: "Run" }).last()).toContainText("Running · rev 2 · Python");
  // One click starts one analysis, so the shelf holds two results and one progress line.
  await expect(shelf.getByRole("tab")).toHaveCount(2);
  await expect(shelf.getByRole("progressbar")).toHaveCount(1);
  await expect(shelf.getByRole("progressbar", { name: "Result 2 progress" })).toBeVisible();
  const result = canvas.getByRole("region", { name: "Result", exact: true });
  await expect(result.getByText(/^Result 1 · /)).toBeVisible();
  fake.finish("Complete");
  await expect(result.getByText(/^Result 2 · /)).toBeVisible();
  await expect(shelf.getByRole("progressbar")).toHaveCount(0);
});

test.describe("when the run does not start", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis`] });

  test("Apply and run says why, and leaves the confirmed revision to the member's own Run", async ({ page }) => {
    const { fake, canvas, studies, block, latest } = await open(page, STEP, true);
    await page.route(`**${api}/topic/t1/analysis`, (route) =>
      route.request().method() === "POST" ? route.fulfill({ status: 500, body: "{}" }) : route.fallback(),
    );
    await block.getByRole("button", { name: "Apply and run" }).click();
    await expect(block).toContainText("Confirmed the studies in your name.");
    await expect(block).toContainText("The run could not start. Try again.");
    expect(latest().confirmation?.revision).toBe(2);
    expect(fake.state().analyses).toEqual([]);
    await expect(studies).toContainText("confirmed · rev 2");
    await expect(canvas.getByRole("button", { name: "Run", exact: true })).toBeEnabled();
  });

  test("Apply and run says the refusal's reason", async ({ page }) => {
    const { block } = await open(page, STEP, true);
    await page.route(`**${api}/topic/t1/analysis`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: "analysis_invalid", error: "the revision's plan has no steps" }) })
        : route.fallback(),
    );
    await block.getByRole("button", { name: "Apply and run" }).click();
    await expect(block).toContainText("The run could not start: the revision's plan has no steps.");
  });
});

test("over a confirmed revision Run would refuse, a proposal to the model applies alone", async ({ page }) => {
  const fixture = studiesFixture();
  const reply: AgentMessage = { ...STEP, proposal: proposalOver(fixture.specs.at(-1)!, { plan: PLAN }) };
  const { fake, block } = await open(page, reply, true, fixture);
  await expect(block.getByRole("button", { name: "Apply and run" })).toHaveCount(0);
  await block.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(block).toContainText("Applied 1 change");
  await expect(block).not.toContainText(CONFIRM_THEN_RUN);
  expect(fake.state().analyses).toEqual([]);
});

test("over an unconfirmed revision a proposal to the model applies alone, and leaves Confirm and Run to the member", async ({ page }) => {
  const { fake, studies, block } = await open(page, STEP, false);
  await expect(block.getByRole("button", { name: "Apply and run" })).toHaveCount(0);
  await block.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(block).toContainText(CONFIRM_THEN_RUN);
  await expect(studies).toContainText("Not confirmed");
  expect(fake.state().analyses).toEqual([]);
});

test("a proposal touching more than the model applies alone, until only its steps are ticked", async ({ page }) => {
  const { fake, studies, block, latest } = await open(page, STEP_AND_MEASURE, true);
  await expect(block.getByRole("button", { name: "Apply and run" })).toHaveCount(0);
  await block.getByRole("checkbox", { name: "Change the measure" }).click();
  await expect(block.getByRole("button", { name: "Apply and run" })).toBeVisible();
  await block.getByRole("checkbox", { name: "Change the measure" }).click();

  await block.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(block).toContainText("Applied 2 changes");
  expect(latest().revision).toBe(2);
  expect(latest().confirmation).toBeUndefined();
  await expect(studies).toContainText("Not confirmed");
  expect(fake.state().analyses).toEqual([]);
});

test.describe("a measure changed at once after a proposal with a new step", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec/${SPEC}`] });

  test("saves the step the proposal added and the measure, the second write built over the first", async ({ page }) => {
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }));
    const added = { step: "s2", call: "effect_sizes", params: [{ name: "measure", value: "odds_ratio" }], why: "Adds the effect size." };
    const reply: AgentMessage = { text: "Adds an effect size.", proposal: proposalOver(SPEC_1, { plan: [...SPEC_1.plan, added] }) };
    const fake = createFake({ fixture: counted(), replies: [[reply]] });
    await serveFake(page, fake);
    await page.route(`**${api}/topic/t1/analysis-spec/${SPEC}`, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await new Promise((resolve) => setTimeout(resolve, 500));
      return route.fallback();
    });
    await page.goto(`/topics/t1/topic-workbench/${SPEC}`);
    const chat = page.getByRole("complementary", { name: "Stats agent" });
    await chat.getByRole("list", { name: "Suggestions" }).getByRole("button").first().click();
    const block = chat.getByRole("listitem", { name: "Proposal" });
    await block.getByRole("button", { name: "Apply", exact: true }).click();
    const yourData = page.getByRole("region", { name: "Your data" });
    await yourData.getByRole("button", { name: /Measure/ }).click();
    await page.getByRole("radio", { name: "Risk ratio" }).click();
    await expect(yourData).toContainText("Measure changed from");
    await expect(page.getByRole("radio", { name: "Risk ratio" })).not.toHaveAttribute("disabled");
    const saved = fake.state().specs.filter((s) => s.id === SPEC).at(-1)!;
    expect(saved.plan.map((p) => p.step)).toContain("s2");
    expect(saved.selection?.measure).toBe(AnalysisMeasure_Kind.RiskRatio);
    expect(saved.plan.find((p) => p.step === "s2")?.params[0]?.value).toBe("risk_ratio");
  });
});
