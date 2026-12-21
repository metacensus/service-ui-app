import { AnalysisFilter_Operator, AnalysisMeasure_Kind, AnalysisSandbox_Kind, apiPrefix as api, type AnalysisSpec } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import type { SpecPatch } from "../src/features/workbench/spec/model";
import { OTHER_FIELDS, yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

// A saved revision's studies, and as2's result, name their papers.
test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

async function open(page: Page, counts: string[] = []) {
  const fake = createFake({ fixture: yourDataFixture(undefined, counts) });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  return { fake, yourData };
}

test("each control shows its name above its value, and its popover lists the field's values with row counts", async ({ page }) => {
  const { yourData } = await open(page);
  await expect(yourData).toContainText("Filters you set. Click a value to change it.");
  for (const name of [/Outcome toxicity/, /Exposure variant/, /Comparator wild type/, /Measure Odds ratio/, /Values Reported/])
    await expect(yourData.getByRole("button", { name })).toBeVisible();

  const outcome = yourData.getByRole("button", { name: /Outcome toxicity/ });
  const box = (await outcome.boundingBox())!;
  expect(box.height).toBeGreaterThan(36);

  await outcome.click();
  const values = page.getByRole("list", { name: "outcome values" });
  await expect(values.getByRole("listitem")).toHaveText(["toxicity · 4 rows", "response · 4 rows", "survival · 0 rows"]);
  await expect(values.getByRole("checkbox", { name: /toxicity/ })).toBeChecked();
  await expect(values.getByRole("checkbox", { name: /toxicity/ })).toBeDisabled();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a new measure sets the plan's effect_sizes steps with it, says so, and the popover shows the new measure", async ({ page }) => {
  const fixture = yourDataFixture();
  const plan = [{ step: "s1", call: "effect_sizes", params: [{ name: "measure", value: "odds_ratio" }], why: "" }];
  fixture.specs = fixture.specs.map((spec) => (spec.id === "as2" ? { ...spec, plan } : spec));
  const fake = createFake({ fixture });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  const revision = () => fake.state().specs.filter((s) => s.id === "as2").at(-1)!.revision;
  const before = revision();
  await yourData.getByRole("button", { name: /Measure/ }).click();
  await page.getByRole("radio", { name: "Risk ratio" }).click();
  await expect(yourData).toContainText("Measure changed from Odds ratio to Risk ratio. The plan's step s1 now computes Risk ratio.");
  await expect(page.getByRole("radio", { name: "Risk ratio" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Odds ratio" })).not.toBeChecked();
  await expect(page.getByRole("region", { name: "Agent's model" })).toContainText("effect_sizes(measure=risk_ratio)");
  const saved = fake.state().specs.filter((s) => s.id === "as2").at(-1)!;
  expect(saved.selection?.measure).toBe(AnalysisMeasure_Kind.RiskRatio);
  expect(saved.plan[0]!.params[0]!.value).toBe("risk_ratio");
  expect(revision()).toBe(before + 1);
  await page.keyboard.press("Escape");
  await expect(yourData.getByRole("button", { name: /Measure Risk ratio/ })).toBeVisible();
});

test("changing the measure back and forth leaves the selection and the plan agreeing", async ({ page }) => {
  const fixture = yourDataFixture();
  const plan = [{ step: "s1", call: "effect_sizes", params: [{ name: "measure", value: "odds_ratio" }], why: "" }];
  fixture.specs = fixture.specs.map((spec) => (spec.id === "as2" ? { ...spec, plan } : spec));
  const fake = createFake({ fixture });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await yourData.getByRole("button", { name: /Measure/ }).click();
  await page.getByRole("radio", { name: "Risk ratio" }).click();
  await expect(yourData).toContainText("Measure changed from Odds ratio to Risk ratio.");
  await page.getByRole("radio", { name: "Odds ratio" }).click();
  await expect(yourData).toContainText("Measure changed from Risk ratio to Odds ratio.");
  const saved = () => fake.state().specs.filter((s) => s.id === "as2").at(-1)!;
  await expect.poll(() => [saved().selection?.measure, saved().plan[0]!.params[0]!.value]).toEqual([AnalysisMeasure_Kind.OddsRatio, "odds_ratio"]);
});

/** Holds every save of as2 until the returned release is called. */
async function holdSaves(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${api}/topic/t1/analysis-spec/as2`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    return route.fallback();
  });
  return release;
}

test("a measure chosen while another saves is saved after it, with focus kept on the radio chosen", async ({ page }) => {
  const fixture = yourDataFixture();
  const plan = [{ step: "s1", call: "effect_sizes", params: [{ name: "measure", value: "odds_ratio" }], why: "" }];
  fixture.specs = fixture.specs.map((spec) => (spec.id === "as2" ? { ...spec, plan } : spec));
  const fake = createFake({ fixture });
  await serveFake(page, fake);
  const release = await holdSaves(page);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await yourData.getByRole("button", { name: /Measure/ }).click();
  await page.getByRole("radio", { name: "Risk ratio" }).click();
  await expect(page.getByRole("radio", { name: "Risk ratio" })).toBeChecked();
  await page.getByRole("radio", { name: "Odds ratio" }).click();
  await expect(page.getByRole("radio", { name: "Odds ratio" })).toBeChecked();
  release();
  await expect(yourData).toContainText("Measure changed from Risk ratio to Odds ratio.");
  await expect(page.getByRole("radio", { name: "Odds ratio" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Odds ratio" })).toBeFocused();
  expect(fake.state().specs.filter((s) => s.id === "as2").slice(-2).map((s) => [s.revision, s.selection?.measure])).toEqual([
    [4, AnalysisMeasure_Kind.RiskRatio],
    [5, AnalysisMeasure_Kind.OddsRatio],
  ]);
  await expect(page.getByRole("radio", { name: "Odds ratio" }).locator("xpath=ancestor::div[@aria-disabled]")).toHaveCount(0);
});

test("two values ticked in one list before the first save returns are both saved, with no notice", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const release = await holdSaves(page);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("checkbox", { name: /response/ }).click();
  await page.getByRole("checkbox", { name: /survival/ }).click();
  release();
  await expect(yourData.getByRole("button", { name: /Outcome toxicity, response, survival/ })).toBeVisible();
  expect(fake.state().specs.filter((s) => s.id === "as2").at(-1)!.selection?.outcome?.values).toEqual(["toxicity", "response", "survival"]);
  await expect(page.getByText(/has a newer revision/)).toHaveCount(0);
});

test("changing Measure with the arrow keys keeps focus on the group while it saves", async ({ page }) => {
  const { yourData } = await open(page);
  await yourData.getByRole("button", { name: /Measure/ }).click();
  await page.getByRole("radio", { name: "Odds ratio" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Risk ratio" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Risk ratio" })).toBeFocused();
  await expect(yourData).toContainText("Measure changed from Odds ratio to Risk ratio.");
  await expect(page.getByRole("radio", { name: "Risk ratio" })).toBeFocused();
});

test.describe("a measure changed behind a change another member saved", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec/as2`] });

  test("is not saved over their step, and the notice about the newer revision stays", async ({ page }) => {
    const { fake, yourData } = await open(page);
    const { id, revision, question, selection, comparability, plan } = fake.state().specs.filter((s) => s.id === "as2").at(-1)!;
    const theirs = { step: "s2", call: "effect_sizes", params: [{ name: "measure", value: "odds_ratio" }], why: "" };
    fake.handle("POST", `${api}/topic/t1/analysis-spec/${id}`, { topicId: "t1", analysisSpecId: id, expectedRevision: revision, question, selection, comparability, plan: [...plan, theirs] });
    await page.route(`**${api}/topic/t1/analysis-spec/as2`, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await new Promise((resolve) => setTimeout(resolve, 600));
      return route.fallback();
    });
    await yourData.getByRole("button", { name: /Values/ }).click();
    await page.getByRole("radio", { name: "Reported and derived" }).click();
    await page.keyboard.press("Escape");
    await yourData.getByRole("button", { name: /Measure/ }).click();
    await page.getByRole("radio", { name: "Risk ratio" }).click();
    await expect(page.getByRole("radio", { name: "Risk ratio" })).toBeChecked();
    // Both saves have answered once the group shows the reread measure.
    await expect(page.getByRole("radio", { name: "Odds ratio" })).toBeChecked();
    await expect(page.getByText(/has a newer revision/)).toBeVisible();
    await expect(yourData).not.toContainText("Measure changed from");
    const saved = fake.state().specs.filter((s) => s.id === "as2").at(-1)!;
    expect(saved.plan.map((p) => p.step)).toContain("s2");
    expect(saved.selection?.measure).toBe(selection?.measure);
    await expect(page.getByText(/has a newer revision/)).toBeVisible();
    await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
  });
});

test.describe("a refused measure change", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec/as2`] });

  test("a measure change refused by the server says so, shows no note, and leaves the measure and the plan", async ({ page }) => {
    const fixture = yourDataFixture();
    const plan = [{ step: "s1", call: "effect_sizes", params: [{ name: "measure", value: "odds_ratio" }], why: "" }];
    fixture.specs = fixture.specs.map((spec) => (spec.id === "as2" ? { ...spec, plan } : spec));
    await serveFake(page, createFake({ fixture }));
    await page.route(`**${api}/topic/t1/analysis-spec/as2`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: "Refused.", code: "invalid_content" }) })
        : route.fallback(),
    );
    await page.goto("/topics/t1/topic-workbench/as2");
    const yourData = page.getByRole("region", { name: "Your data" });
    await yourData.getByRole("button", { name: /Measure/ }).click();
    await page.getByRole("radio", { name: "Risk ratio" }).click();
    await expect(yourData).toContainText("The change was not saved: Refused.");
    await expect(yourData).not.toContainText("Measure changed from");
    await expect(page.getByRole("region", { name: "Agent's model" })).toContainText("effect_sizes(measure=odds_ratio)");
  });
});

test("the counts show the frame's default preselected, a pick saves nothing, and Save counts writes the pair in one revision", async ({ page }) => {
  const { fake, yourData } = await open(page, ["events", "total", "n_other"]);
  const revisions = () => fake.state().specs.filter((s) => s.id === "as2");
  const latest = () => revisions().at(-1)!;
  const before = revisions().length;
  expect(latest().selection?.counts).toBeUndefined();

  await yourData.getByRole("button", { name: /Counts Not set/ }).click();
  await expect(page.getByLabel("Events", { exact: true })).toHaveValue("events");
  await expect(page.getByLabel("Total", { exact: true })).toHaveValue("total");
  await page.getByRole("button", { name: "Save counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts events of total/ })).toBeVisible();
  expect(latest().selection?.counts).toEqual({ events: "events", total: "total" });
  expect(revisions()).toHaveLength(before + 1);

  await page.getByLabel("Events", { exact: true }).selectOption("n_other");
  await page.getByLabel("Total", { exact: true }).selectOption("events");
  await expect(page.getByLabel("Total", { exact: true })).toHaveValue("events");
  expect(revisions()).toHaveLength(before + 1);
  await page.getByRole("button", { name: "Save counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts n_other of events/ })).toBeVisible();
  expect(latest().selection?.counts).toEqual({ events: "n_other", total: "events" });
  expect(revisions()).toHaveLength(before + 2);
  await expect(page.getByRole("button", { name: "Save counts" })).toBeDisabled();

  await page.getByRole("button", { name: "No counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts Not set/ })).toBeVisible();
  expect(latest().selection?.counts).toBeUndefined();
});

test("under counts the arms may share a field, and each arm's value list leaves out the other's value", async ({ page }) => {
  const fake = createFake({ fixture: yourDataFixture(undefined, ["events", "total"]) });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/new?run=run-1&sandbox=r");
  const yourData = page.getByRole("region", { name: "Your data" });

  for (const [clause, field, value] of [
    ["Outcome", "outcome", "toxicity"],
    ["Exposure", "exposure", "variant"],
    ["Comparator", "exposure", "other"],
  ]) {
    await yourData.getByRole("button", { name: new RegExp(`^${clause} Not set`) }).click();
    await page.getByRole("button", { name: "Choose a field" }).click();
    const picker = page.getByRole("dialog", { name: `Set ${clause}` });
    await picker.getByRole("button", { name: new RegExp(`^${field}`) }).click();
    await picker.getByRole("checkbox", { name: new RegExp(`^${value}`) }).click();
    await picker.getByRole("button", { name: `Set ${clause}` }).click();
    await expect(yourData.getByRole("button", { name: new RegExp(`^${clause} ${value}`) })).toBeVisible();
    await page.keyboard.press("Escape");
  }

  await yourData.getByRole("button", { name: /^Exposure variant/ }).click();
  const values = page.getByRole("list", { name: "exposure values" });
  await expect(values.getByRole("checkbox", { name: /^variant/ })).toBeVisible();
  await expect(values.getByRole("checkbox", { name: /^other/ })).toHaveCount(0);
});

test("a change writes the spec at its revision, and the control shows it", async ({ page }) => {
  const { fake, yourData } = await open(page);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("checkbox", { name: /response/ }).click();
  await expect(yourData.getByRole("button", { name: /Outcome toxicity, response/ })).toBeVisible();

  const written = fake.state().specs.filter((s) => s.id === "as2").at(-1)!;
  expect(written.revision).toBe(4);
  expect(written.selection?.outcome?.values).toEqual(["toxicity", "response"]);
  expect(written.confirmation).toBeUndefined();

  await page.keyboard.press("Escape");
  await yourData.getByRole("button", { name: /Values/ }).click();
  await page.getByRole("radio", { name: "Reported and derived" }).click();
  await expect(yourData.getByRole("button", { name: /Values Reported and derived/ })).toBeVisible();
  expect(fake.state().specs.filter((s) => s.id === "as2").at(-1)!.selection?.includeDerived).toBe(true);
});

test.describe("over a newer revision", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec/as2`] });

  test("a write rereads the spec and says so", async ({ page }) => {
    const { fake, yourData } = await open(page);
    const { id, revision, question, selection, comparability, plan } = fake.state().specs.filter((s) => s.id === "as2").at(-1)!;
    fake.handle("POST", `${api}/topic/t1/analysis-spec/${id}`, {
      topicId: "t1",
      analysisSpecId: id,
      expectedRevision: revision,
      question,
      selection: { ...selection, includeDerived: true },
      comparability,
      plan,
    });

    await yourData.getByRole("button", { name: /Measure/ }).click();
    await page.getByRole("radio", { name: "Risk ratio" }).click();
    await expect(page.getByText(/has a newer revision/)).toBeVisible();
    await expect(yourData.getByRole("button", { name: /Measure Odds ratio/ })).toBeVisible();
    await expect(yourData.getByRole("button", { name: /Values Reported and derived/ })).toBeVisible();
  });
});

test.describe("a write the server refuses", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec/as2`] });

  test("is said in the section, and the value stays", async ({ page }) => {
    const { yourData } = await open(page);
    await page.route(`**${api}/topic/t1/analysis-spec/as2`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: "A value is not in the vocabulary.", code: "invalid_content" }) })
        : route.fallback(),
    );
    await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
    await page.getByRole("checkbox", { name: /response/ }).click();
    await expect(yourData).toContainText("The change was not saved: A value is not in the vocabulary.");
    await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  });
});

test.describe("while a proposal is previewed", () => {
  const filter = (field: string, values: string[]) => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });

  /** Opens as2, holding a setting filter, with the agent's proposal of `patch` over it pinned in preview. */
  async function previewing(page: Page, patch: (as2: AnalysisSpec) => SpecPatch) {
    const fixture = yourDataFixture();
    fixture.specs = fixture.specs.map((spec) => (spec.id === "as2" ? { ...spec, selection: { ...spec.selection!, filters: [filter("setting", ["inpatient"])] } } : spec));
    const as2 = fixture.specs.filter((s) => s.id === "as2").at(-1)!;
    const fake = createFake({ fixture, replies: [[{ text: "A proposal.", proposal: proposalOver(as2, patch(as2)) }]] });
    await serveFake(page, fake);
    await page.goto("/topics/t1/topic-workbench/as2");
    const yourData = page.getByRole("region", { name: "Your data" });
    await expect(yourData.getByRole("button", { name: /setting inpatient/ })).toBeVisible();
    const chat = page.getByRole("complementary", { name: "Stats agent" });
    await chat.getByRole("list", { name: "Suggestions" }).getByRole("button").first().click();
    const preview = chat.getByRole("listitem", { name: "Proposal" }).getByRole("button", { name: "Preview" });
    await preview.click();
    const written = () => fake.state().specs.filter((s) => s.id === "as2" && s.revision > as2.revision);
    return { yourData, preview, written };
  }

  test("a value ticked where the proposal adds a filter saves none of the proposal", async ({ page }) => {
    const { yourData, written } = await previewing(page, (as2) => ({ selection: { filters: [...as2.selection!.filters, filter("region", ["EU"])] } }));
    await expect(yourData.getByRole("button", { name: /region EU/ })).toBeVisible();
    await yourData.getByRole("button", { name: /setting inpatient/ }).click();
    await page.getByRole("checkbox", { name: /^outpatient/ }).click();
    await expect.poll(() => written().length).toBe(1);
    expect(written()[0]!.selection?.filters.map((f) => [f.field, f.values])).toEqual([["setting", ["inpatient", "outpatient"]]]);
  });

  test("a value ticked in a clause the proposal moves to another field leaves the saved clause as it is", async ({ page }) => {
    const { yourData, preview, written } = await previewing(page, () => ({ selection: { outcome: filter("region", ["EU"]) } }));
    await yourData.getByRole("button", { name: /^Outcome EU/ }).click();
    await page.getByRole("checkbox", { name: /^US/ }).click();
    await page.keyboard.press("Escape");
    await preview.click();
    // Hovering or focusing the proposal previews it too.
    await page.getByRole("heading", { name: "Risk by dose", level: 1 }).click();
    await page.mouse.move(1400, 880);
    await yourData.getByRole("button", { name: /^Outcome toxicity/ }).click();
    await page.getByRole("checkbox", { name: /^response/ }).click();
    await expect(yourData.getByRole("button", { name: /^Outcome toxicity, response/ })).toBeVisible();
    expect(written().map((s) => [s.selection?.outcome?.field, s.selection?.outcome?.values])).toEqual([["outcome", ["toxicity", "response"]]]);
  });
});

test("a new exploration whose fields are not named after its clauses is completed by hand, and created", async ({ page }) => {
  const fake = createFake({ fixture: yourDataFixture(OTHER_FIELDS, ["events", "total"]) });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/new?run=run-1&sandbox=r");
  const yourData = page.getByRole("region", { name: "Your data" });

  for (const [clause, field, value] of [
    ["Outcome", "outcome_clean", "toxicity"],
    ["Exposure", "variant", "variant"],
    ["Comparator", "arm", "wild type"],
  ]) {
    await yourData.getByRole("button", { name: new RegExp(`^${clause} Not set`) }).click();
    await page.getByRole("button", { name: "Choose a field" }).click();
    const picker = page.getByRole("dialog", { name: `Set ${clause}` });
    await picker.getByRole("button", { name: new RegExp(`^${field}`) }).click();
    await picker.getByRole("checkbox", { name: new RegExp(`^${value}`) }).click();
    await picker.getByRole("button", { name: `Set ${clause}` }).click();
    await expect(picker).toBeHidden();
    await expect(yourData.getByRole("button", { name: new RegExp(`^${clause} ${value}`) })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await expect(page).toHaveURL(/new\?run=run-1/);

  await yourData.getByRole("button", { name: /^Measure Not set/ }).click();
  await page.getByRole("radio", { name: "Odds ratio" }).click();
  await expect(page).toHaveURL(/\/topic-workbench\/as-new-1/);
  await expect(yourData.getByRole("button", { name: /^Measure Odds ratio/ })).toBeVisible();
  expect(fake.state().specs.find((s) => s.id === "as-new-1")?.sandbox).toBe(AnalysisSandbox_Kind.StatsR);
  expect(fake.state().specs.find((s) => s.id === "as-new-1")?.selection?.counts).toEqual({ events: "events", total: "total" });
});

test("+ Add filter opens the picker in focus: fields grouped with fill, values ticked, live counts", async ({ page }) => {
  const { fake, yourData } = await open(page);
  await yourData.getByRole("button", { name: "Add filter" }).click();
  const picker = page.getByRole("dialog", { name: "Add filter" });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("status")).toHaveText("Keeps 4 of 8 rows · 3 of 3 studies");
  await expect(picker.getByRole("button", { name: "Add filter" })).toBeDisabled();
  await expect(picker.getByRole("button", { name: /^setting/ })).toContainText("100% filled");
  await expect(picker.getByRole("button", { name: /^region/ })).toContainText("13% filled");
  await expect(picker.getByRole("button", { name: /^region/ })).toHaveAttribute("data-sparse", "");
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await picker.getByRole("searchbox", { name: "Search fields" }).fill("treated");
  await expect(picker.getByRole("button", { name: /^region/ })).toHaveCount(0);
  await picker.getByRole("button", { name: /^setting/ }).click();
  const values = picker.getByRole("list", { name: "setting values" });
  await expect(values.getByRole("listitem")).toHaveText(["inpatient · 5 rows · 2 studies", "outpatient · 3 rows · 1 study"]);

  await values.getByRole("checkbox", { name: /^inpatient/ }).check();
  await expect(picker.getByRole("status")).toHaveText("Keeps 3 of 8 rows · 2 of 3 studies");
  await picker.getByRole("button", { name: "Add filter" }).click();

  await expect(picker).toBeHidden();
  await expect(yourData.getByRole("button", { name: /setting inpatient/ })).toBeVisible();
  expect(fake.state().specs.filter((s) => s.id === "as2").at(-1)!.selection?.filters.map((f) => [f.field, f.values])).toEqual([
    ["setting", ["inpatient"]],
  ]);
});

test("Cancel closes the picker and writes nothing", async ({ page }) => {
  const { fake, yourData } = await open(page);
  await yourData.getByRole("button", { name: "Add filter" }).click();
  const picker = page.getByRole("dialog", { name: "Add filter" });
  await picker.getByRole("button", { name: /^setting/ }).click();
  await picker.getByRole("checkbox", { name: /^outpatient/ }).check();
  await picker.getByRole("button", { name: "Cancel" }).click();
  await expect(picker).toBeHidden();
  expect(fake.state().specs.filter((s) => s.id === "as2")).toHaveLength(3);
});
