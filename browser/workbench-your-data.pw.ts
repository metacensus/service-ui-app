import { AnalysisFilter_Operator, AnalysisMeasure_Kind, AnalysisSandbox_Kind, apiPrefix as api, type AnalysisSpec } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { SUGGESTIONS } from "../src/features/workbench/chat/thread";
import { createFake } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import type { SpecPatch } from "../src/features/workbench/spec/model";
import { OTHER_FIELDS, yourDataFixture } from "../src/features/workbench/your-data/fixtures";
import { SAVE_RULE } from "../src/features/workbench/your-data/save";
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

const filter = (field: string, values: string[]) => ({ field, operator: AnalysisFilter_Operator.In, values, acts: [] });

/** The open editor, which a part's line and + Add filter open beside the list. */
const panelOf = (page: Page) => page.getByRole("region", { name: /^(Edit .+|Add filter)$/ });

/** Starts a new exploration of the first data set in R, as the entry page does, and lands on its Workbench. */
async function start(page: Page) {
  await page.goto("/topics/t1/topic-workbench");
  await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
  await page.getByRole("radio", { name: "R", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/topic-workbench\/as-new-1$/);
}

/** Done saves what was ticked, and closes the editor. */
async function closePanel(page: Page) {
  await panelOf(page).getByRole("button", { name: "Done" }).click();
  await expect(panelOf(page)).toBeHidden();
}

const savedOf = (fake: ReturnType<typeof createFake>) => () => fake.state().specs.filter((s) => s.id === "as2");

test("each control shows its name above its value, and one click opens an editor of fields with top values beside it", async ({ page }) => {
  const { yourData } = await open(page);
  const groups = { question: yourData.getByRole("group", { name: "The question" }), filters: yourData.getByRole("group", { name: "Filters" }), reading: yourData.getByRole("group", { name: "Reading" }) };
  await expect(groups.question).toHaveAccessibleDescription("ready");
  await expect(groups.filters).toHaveAccessibleDescription("optional");
  for (const [group, names] of [
    [groups.question, [/Outcome toxicity/, /Exposure variant/, /Comparator wild type/, /Measure Odds ratio/]],
    [groups.filters, [/Add filter/]],
    [groups.reading, [/Counts/, /Values Reported/]],
  ] as const)
    for (const name of names) await expect(group.getByRole("button", { name })).toBeVisible();

  const outcome = yourData.getByRole("button", { name: /Outcome toxicity/ });
  await outcome.click();
  await expect(outcome).toHaveAttribute("aria-pressed", "true");
  const panel = panelOf(page);
  await expect(panel.getByRole("button", { name: /^setting/ })).toContainText("inpatient 5 · outpatient 3");
  await expect(panel.getByRole("button", { name: /^outcome/ })).toHaveAttribute("aria-pressed", "true");
  const values = panel.getByRole("table", { name: "outcome values" });
  await expect(values.getByRole("columnheader")).toHaveText(["Value", "Is or is not", "Rows", "Papers"]);
  await expect(values.getByRole("row").filter({ has: page.getByRole("group") })).toHaveText([/^toxicity.*43$/, /^response.*32$/]);
  await expect(values.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(values.getByRole("checkbox")).toHaveCount(0);
  await expect(panel.getByRole("status")).toHaveText("Keeps 4 of 8 rows · 3 of 3 papers · whole selection");
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a new measure sets the plan's effect_sizes steps with it, says so, and the editor shows the new measure", async ({ page }) => {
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
  await expect(page.getByRole("region", { name: "Model", exact: true })).toContainText("effect_sizes(measure=risk_ratio)");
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

test("two values ticked in one panel are written together on Done, with no notice", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const release = await holdSaves(page);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.getByRole("button", { name: "Show 1 value with no rows" }).click();
  await page.getByRole("group", { name: "survival", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await closePanel(page);
  release();
  await expect(yourData.getByRole("button", { name: /Outcome toxicity, response, survival/ })).toBeVisible();
  expect(savedOf(fake)().at(-1)!.selection?.outcome?.values).toEqual(["toxicity", "response", "survival"]);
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
    await expect(page.getByRole("region", { name: "Model", exact: true })).toContainText("effect_sizes(measure=odds_ratio)");
  });
});

test("the counts preselect nothing, list every count field, and Save counts writes the pair in one revision", async ({ page }) => {
  const { fake, yourData } = await open(page, ["x1", "überlebt", "stichprobe"]);
  const revisions = () => fake.state().specs.filter((s) => s.id === "as2");
  const latest = () => revisions().at(-1)!;
  const before = revisions().length;
  expect(latest().selection?.counts).toBeUndefined();

  await yourData.getByRole("button", { name: /Counts Not set/ }).click();
  const events = page.getByLabel("Events", { exact: true });
  const total = page.getByLabel("Total", { exact: true });
  await expect(events).toHaveValue("");
  await expect(total).toHaveValue("");
  await expect(events.getByRole("option")).toHaveText(["Choose a field", "x1", "überlebt", "stichprobe"]);
  await expect(page.getByRole("button", { name: "Save counts" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "No counts" })).toHaveCount(0);

  await events.selectOption("überlebt");
  await total.selectOption("stichprobe");
  expect(revisions()).toHaveLength(before);
  await page.getByRole("button", { name: "Save counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts überlebt of stichprobe/ })).toBeVisible();
  expect(latest().selection?.counts).toEqual({ events: "überlebt", total: "stichprobe" });
  expect(revisions()).toHaveLength(before + 1);

  await events.selectOption("x1");
  await total.selectOption("überlebt");
  await expect(total).toHaveValue("überlebt");
  expect(revisions()).toHaveLength(before + 1);
  await page.getByRole("button", { name: "Save counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts x1 of überlebt/ })).toBeVisible();
  expect(latest().selection?.counts).toEqual({ events: "x1", total: "überlebt" });
  expect(revisions()).toHaveLength(before + 2);
  await expect(page.getByRole("button", { name: "Save counts" })).toBeDisabled();

  await page.getByRole("button", { name: "No counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts Not set/ })).toBeVisible();
  expect(latest().selection?.counts).toBeUndefined();
});

/** Sets a clause not yet set to `value` of `field`, through its panel. */
async function setClause(page: Page, yourData: ReturnType<Page["getByRole"]>, clause: string, field: RegExp, value: RegExp) {
  await yourData.getByRole("button", { name: new RegExp(`^${clause} Not set`) }).click();
  const panel = panelOf(page);
  await expect(panel.getByText("Pick a field to see its values.")).toBeVisible();
  await panel.getByRole("button", { name: field }).click();
  await panel.getByRole("group", { name: value, exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel).toBeHidden();
}

test("under counts the arms may share a field, and the other arm's value is disabled, naming the arm", async ({ page }) => {
  const fake = createFake({ fixture: yourDataFixture(undefined, ["events", "total"]) });
  await serveFake(page, fake);
  await start(page);
  const yourData = page.getByRole("region", { name: "Your data" });

  await setClause(page, yourData, "Outcome", /^outcome/, /^toxicity/);
  await setClause(page, yourData, "Exposure", /^exposure/, /^variant/);
  await yourData.getByRole("button", { name: /Counts Not set/ }).click();
  await page.getByLabel("Events", { exact: true }).selectOption("events");
  await page.getByLabel("Total", { exact: true }).selectOption("total");
  await page.getByRole("button", { name: "Save counts" }).click();
  await expect(yourData.getByRole("button", { name: /Counts events of total/ })).toBeVisible();
  await page.getByLabel("Events", { exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Events", { exact: true })).toBeHidden();
  await setClause(page, yourData, "Comparator", /^exposure/, /^other/);
  await expect(yourData.getByRole("button", { name: /^Comparator other/ })).toBeVisible();

  await yourData.getByRole("button", { name: /^Exposure variant/ }).click();
  const values = panelOf(page).getByRole("table", { name: "exposure values" });
  await expect(values.getByRole("group", { name: "variant", exact: true }).getByRole("button", { name: "is", exact: true })).toBeEnabled();
  await expect(values.getByRole("row", { name: /other · used by Comparator/ })).toHaveCount(1);
  await expect(values.getByRole("group", { name: "other", exact: true }).getByRole("button", { name: "is", exact: true })).toBeDisabled();
  await expect(values.getByRole("group", { name: "other", exact: true }).getByRole("button", { name: "is not", exact: true })).toBeDisabled();
});

test("the editor sits beside the list at 1440 and below it at 390", async ({ page }) => {
  const { yourData } = await open(page);
  const outcome = yourData.getByRole("button", { name: /Outcome toxicity/ });
  await outcome.click();
  const editor = panelOf(page);
  await expect(editor.getByRole("table", { name: "outcome values" })).toBeVisible();
  const line = (await outcome.boundingBox())!;
  const beside = (await editor.boundingBox())!;
  expect(beside.x, "beside the list").toBeGreaterThan(line.x + line.width - 1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  const lineAt = (await outcome.boundingBox())!;
  const below = (await editor.boundingBox())!;
  expect(below.y, "below the list").toBeGreaterThan(lineAt.y);
  expect(below.x).toBeLessThan(lineAt.x + 40);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("ticks write nothing while the editor is open, and Done writes one revision", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const revisions = savedOf(fake);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.getByRole("button", { name: "Show 1 value with no rows" }).click();
  await page.getByRole("group", { name: "survival", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.getByRole("group", { name: "survival", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await expect(panelOf(page).getByRole("status")).toHaveText("Keeps 7 of 8 rows · 3 of 3 papers · whole selection");
  expect(revisions()).toHaveLength(3);
  await expect(yourData.getByRole("button", { name: /Outcome toxicity$/ })).toBeVisible();
  await closePanel(page);
  await expect(yourData.getByRole("button", { name: /Outcome toxicity, response/ })).toBeVisible();

  const written = revisions().at(-1)!;
  expect(revisions()).toHaveLength(4);
  expect(written.revision).toBe(4);
  expect(written.selection?.outcome?.values).toEqual(["toxicity", "response"]);
  expect(written.confirmation).toBeUndefined();

  await yourData.getByRole("button", { name: /Values/ }).click();
  await page.getByRole("radio", { name: "Reported and derived" }).click();
  await expect(yourData.getByRole("button", { name: /Values Reported and derived/ })).toBeVisible();
  expect(fake.state().specs.filter((s) => s.id === "as2").at(-1)!.selection?.includeDerived).toBe(true);
});

test("Escape closes a panel without writing, and the panel reopens on the saved filter", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const revisions = savedOf(fake);
  const before = revisions().length;
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  const response = () => page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true });
  await response().click();
  await page.keyboard.press("Escape");
  await expect(panelOf(page)).toBeHidden();
  await yourData.getByRole("button", { name: /Outcome toxicity$/ }).click();
  await expect(response()).toHaveAttribute("aria-pressed", "false");
  await expect(panelOf(page).getByText(SAVE_RULE)).toBeVisible();
  expect(revisions()).toHaveLength(before);
});

test("Done on a panel unchanged writes nothing, and neither does it with no value ticked", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const revisions = savedOf(fake);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await closePanel(page);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await page.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await expect(panelOf(page).getByRole("status")).toContainText("No value chosen: Done leaves Outcome as it was");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(panelOf(page)).toBeHidden();
  await expect(yourData.getByRole("button", { name: /Outcome toxicity$/ })).toBeVisible();
  expect(revisions()).toHaveLength(3);
});

test("a value's is not writes a NotIn on close, and the foot's rule and total follow it", async ({ page }) => {
  const { fake, yourData } = await open(page);
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  const panel = panelOf(page);
  await expect(panel.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByText("Keeps rows where the value is toxicity.")).toBeVisible();
  await expect(panel.getByRole("status")).toHaveText("Keeps 4 of 8 rows · 3 of 3 papers · whole selection");
  await panel.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is not", exact: true }).click();
  await expect(panel.getByRole("group", { name: "toxicity", exact: true }).getByRole("button", { name: "is not", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByText("Leaves out rows where the value is toxicity.")).toBeVisible();
  await expect(panel.getByRole("status")).toHaveText("Keeps 3 of 8 rows · 2 of 3 papers · whole selection");
  expect(savedOf(fake)()).toHaveLength(3);
  await closePanel(page);
  await expect(yourData.getByRole("button", { name: /Outcome not toxicity/ })).toBeVisible();
  const saved = savedOf(fake)().at(-1)!.selection!.outcome!;
  expect([saved.operator, saved.values]).toEqual([AnalysisFilter_Operator.NotIn, ["toxicity"]]);
});

test("replacing a set clause's field writes the new field with its ticked values, and a field chosen with nothing ticked writes nothing", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const clauses = () => savedOf(fake)().at(-1)!.selection!;
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  const panel = panelOf(page);
  await panel.getByRole("button", { name: /^setting/ }).click();
  await expect(panel.getByRole("table", { name: "setting values" })).toBeVisible();
  await closePanel(page);
  expect(savedOf(fake)()).toHaveLength(3);
  await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();

  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  await panel.getByRole("button", { name: /^setting/ }).click();
  await panel.getByRole("group", { name: "outpatient", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await closePanel(page);
  await expect(yourData.getByRole("button", { name: /Outcome setting outpatient|Outcome outpatient/ })).toBeVisible();
  expect([clauses().outcome?.field, clauses().outcome?.values, clauses().outcome?.acts]).toEqual(["setting", ["outpatient"], []]);
});

test("a filter's chip opens its panel, the search leaves the fields holding a value, and Remove filter writes the removal", async ({ page }) => {
  const fixture = yourDataFixture();
  const withFilter = (spec: AnalysisSpec) => (spec.id === "as2" ? { ...spec, selection: { ...spec.selection!, filters: [filter("setting", ["inpatient"])] } } : spec);
  fixture.specs = fixture.specs.map(withFilter);
  const fake = createFake({ fixture });
  await serveFake(page, fake);
  await page.goto("/topics/t1/topic-workbench/as2");
  const yourData = page.getByRole("region", { name: "Your data" });
  await yourData.getByRole("button", { name: /setting inpatient/ }).click();
  const panel = panelOf(page);
  await expect(panel.getByRole("table", { name: "setting values" })).toBeVisible();

  await panel.getByRole("searchbox", { name: "Field or value" }).fill("EU");
  await expect(panel.getByRole("button", { name: /^region/ })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^outcome/ })).toHaveCount(0);
  await panel.getByRole("button", { name: "Remove filter" }).click();
  await expect(panel).toBeHidden();
  await expect(yourData.getByRole("button", { name: /setting inpatient/ })).toHaveCount(0);
  expect(savedOf(fake)().at(-1)!.selection?.filters).toEqual([]);
  expect(savedOf(fake)()).toHaveLength(4);
});

test("at 390px the Outcome editor lies within the viewport, with no sideways overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { yourData } = await open(page);
  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  await yourData.getByRole("button", { name: /Outcome toxicity/ }).click();
  const panel = panelOf(page);
  await expect(panel.getByRole("table", { name: "outcome values" })).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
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
    await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
    await closePanel(page);
    await expect(yourData).toContainText("The change was not saved: A value is not in the vocabulary.");
    await expect(yourData.getByRole("button", { name: /Outcome toxicity/ })).toBeVisible();
  });
});

test.describe("while a proposal is previewed", () => {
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
    const chat = page.getByRole("region", { name: "Stats agent" });
    await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
    const preview = chat.getByRole("group", { name: "Proposal", exact: true }).getByRole("button", { name: "Preview" });
    await preview.click();
    const written = () => fake.state().specs.filter((s) => s.id === "as2" && s.revision > as2.revision);
    return { yourData, preview, written };
  }

  test("a value ticked where the proposal adds a filter saves none of the proposal", async ({ page }) => {
    const { yourData, written } = await previewing(page, (as2) => ({ selection: { filters: [...as2.selection!.filters, filter("region", ["EU"])] } }));
    await expect(yourData.getByRole("button", { name: /region EU/ })).toBeVisible();
    await yourData.getByRole("button", { name: /setting inpatient/ }).click();
    await page.getByRole("group", { name: "outpatient", exact: true }).getByRole("button", { name: "is", exact: true }).click();
    await closePanel(page);
    await expect.poll(() => written().length).toBe(1);
    expect(written()[0]!.selection?.filters.map((f) => [f.field, f.values])).toEqual([["setting", ["inpatient", "outpatient"]]]);
  });

  test("a value ticked in a clause the proposal moves to another field leaves the saved clause as it is", async ({ page }) => {
    const { yourData, preview, written } = await previewing(page, () => ({ selection: { outcome: filter("region", ["EU"]) } }));
    await yourData.getByRole("button", { name: /^Outcome EU/ }).click();
    await page.getByRole("button", { name: "Show 1 value with no rows" }).click();
    await page.getByRole("group", { name: "US", exact: true }).getByRole("button", { name: "is", exact: true }).click();
    await closePanel(page);
    await preview.click();
    // Hovering or focusing the proposal previews it too.
    await page.getByRole("heading", { name: "Risk by dose", level: 1 }).click();
    await page.mouse.move(1400, 880);
    await yourData.getByRole("button", { name: /^Outcome toxicity/ }).click();
    await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
    await closePanel(page);
    await expect(yourData.getByRole("button", { name: /^Outcome toxicity, response/ })).toBeVisible();
    expect(written().map((s) => [s.selection?.outcome?.field, s.selection?.outcome?.values])).toEqual([["outcome", ["toxicity", "response"]]]);
  });
});

test("a new exploration whose fields are not named after its clauses is completed by hand, a revision per clause", async ({ page }) => {
  const fake = createFake({ fixture: yourDataFixture(OTHER_FIELDS, ["events", "total"]) });
  await serveFake(page, fake);
  await start(page);
  const yourData = page.getByRole("region", { name: "Your data" });

  await setClause(page, yourData, "Outcome", /^outcome clean/, /^toxicity/);
  await setClause(page, yourData, "Exposure", /^variant/, /^variant/);
  await setClause(page, yourData, "Comparator", /^arm/, /^wild type/);
  for (const [clause, value] of [["Outcome", "toxicity"], ["Exposure", "variant"], ["Comparator", "wild type"]])
    await expect(yourData.getByRole("button", { name: new RegExp(`^${clause} ${value}`) })).toBeVisible();
  await expect(page).toHaveURL(/\/topic-workbench\/as-new-1$/);

  const question = yourData.getByRole("group", { name: "The question" });
  await expect(question).toHaveAccessibleDescription("all four needed to run");
  await yourData.getByRole("button", { name: /^Measure Not set/ }).click();
  await page.getByRole("radio", { name: "Odds ratio" }).click();
  await expect(page).toHaveURL(/\/topic-workbench\/as-new-1/);
  await expect(question).toHaveAccessibleDescription("ready");
  await expect(yourData.getByRole("button", { name: /^Measure Odds ratio/ })).toBeVisible();
  // Created as revision 1, then one revision per clause, at the one address.
  expect(fake.state().specs.filter((s) => s.id === "as-new-1").map((s) => s.revision)).toEqual([1, 2, 3, 4, 5]);
  expect(fake.state().specs.find((s) => s.id === "as-new-1")?.sandbox).toBe(AnalysisSandbox_Kind.StatsR);
  expect(fake.state().specs.find((s) => s.id === "as-new-1")?.selection?.counts).toBeUndefined();
});

test("+ Add filter opens the editor beside the list: fields with top values, values ticked, and one filter written by Done", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const add = yourData.getByRole("button", { name: "Add filter" });
  await add.click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("status")).toHaveText("Keeps 4 of 8 rows · 3 of 3 papers · whole selection");
  await expect(panel.getByText("Pick a field to see its values.")).toBeVisible();
  await expect(panel.getByRole("button", { name: /^setting/ })).toContainText("100% of rows");
  await expect(panel.getByRole("button", { name: /^setting/ })).toContainText("inpatient 5 · outpatient 3");
  await expect(panel.getByRole("button", { name: /^region/ })).toContainText("13% of rows");
  await expect(panel.getByRole("button", { name: /^region/ })).toHaveAttribute("data-sparse", "");
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  const search = panel.getByRole("searchbox", { name: "Field or value" });
  await search.fill("outpatient");
  await expect(panel.getByRole("button", { name: /^region/ })).toHaveCount(0);
  await panel.getByRole("button", { name: /^setting/ }).click();
  const values = panel.getByRole("table", { name: "setting values" });
  await expect(values.getByRole("row").filter({ has: page.getByRole("group") })).toHaveText([/^inpatient.*32$/, /^outpatient.*11$/]);

  await values.getByRole("group", { name: "inpatient", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Keeps 3 of 8 rows · 2 of 3 papers · whole selection");
  expect(savedOf(fake)()).toHaveLength(3);
  await panel.getByRole("button", { name: "Done" }).click();

  await expect(panel).toBeHidden();
  await expect(yourData.getByRole("button", { name: /setting inpatient/ })).toBeVisible();
  expect(savedOf(fake)()).toHaveLength(4);
  expect(savedOf(fake)().at(-1)!.selection?.filters.map((f) => [f.field, f.values])).toEqual([["setting", ["inpatient"]]]);
});

test("Done on + Add filter with a field chosen and no value ticked writes nothing", async ({ page }) => {
  const { fake, yourData } = await open(page);
  await yourData.getByRole("button", { name: "Add filter" }).click();
  const panel = panelOf(page);
  await panel.getByRole("button", { name: /^setting/ }).click();
  await expect(panel.getByRole("status")).toContainText("No value chosen: Done adds no filter");
  await closePanel(page);
  expect(savedOf(fake)()).toHaveLength(3);
});

test("at 390px the three groups stack within the canvas, with no sideways overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { yourData } = await open(page);
  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  const boxes = await Promise.all(["The question", "Filters", "Reading"].map((name) => yourData.getByRole("group", { name }).boundingBox()));
  boxes.slice(1).forEach((box, i) => {
    const above = boxes[i]!;
    expect(box!.x).toBe(above.x);
    expect(box!.y).toBeGreaterThanOrEqual(above.y + above.height);
  });
  const edge = (await yourData.boundingBox())!;
  const past = await yourData.evaluate(
    (root, right) =>
      [...root.querySelectorAll("*")].filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > right + 1).map((el) => `${el.tagName} ${el.textContent?.slice(0, 40)}`),
    edge.x + edge.width,
  );
  expect(past).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("Escape and choosing another part discard what was ticked, and write nothing", async ({ page }) => {
  const { fake, yourData } = await open(page);
  const revisions = savedOf(fake);
  const before = revisions().length;
  const outcome = yourData.getByRole("button", { name: /Outcome toxicity/ });
  await outcome.click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(panelOf(page)).toBeHidden();
  await expect(outcome).toBeFocused();

  await outcome.click();
  await page.getByRole("group", { name: "response", exact: true }).getByRole("button", { name: "is", exact: true }).click();
  await yourData.getByRole("button", { name: /Exposure variant/ }).click();
  await expect(panelOf(page)).toHaveAccessibleName("Edit Exposure");
  expect(revisions()).toHaveLength(before);
  await expect(yourData.getByRole("button", { name: /Outcome toxicity$/ })).toBeVisible();
});
