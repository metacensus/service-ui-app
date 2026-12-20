import { apiPrefix as api, type Paper, type Publication } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { createFake, type Fake } from "../src/features/workbench/fake/fake";
import { namesOf } from "../src/features/workbench/fake/papers";
import { FixtureBuilder } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { SPEC as STUDIES, studiesFixture } from "../src/features/workbench/studies/fixtures";
import { NO_STUDY } from "../src/features/workbench/studies/model";
import { COUNT_TITLES as TITLES, SPEC, computedCountsFixture } from "../src/features/workbench/your-data/computedFixtures";
import { axe, expect, stubApi, test } from "./app";

const NAMES = namesOf(TITLES);

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const paper = (id: string, title: string): Paper => ({
  id,
  recorded: "2026-01-02T00:00:00Z",
  topicId: "t1", publicationId: `pub-${id}`, authorId: "u1",
  publication: { id: `pub-${id}`, recorded: "2026-01-01T00:00:00Z", identifiers: [], title, journal: "", published: "2021", abstract: "", authors: [] } satisfies Publication,
});

/** Opens the fake's exploration in Python. */
async function open(page: Page, fake: Fake, spec = SPEC) {
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: Object.entries(TITLES).map(([id, title]) => paper(id, title)) }) }),
  );
  await serveFake(page, fake);
  await page.goto(`/topics/t1/topic-workbench/${spec}?sandbox=python`);
}

/** The thread's entries, each block or message one item. */
const entries = (page: Page) => page.getByRole("complementary", { name: "Stats agent" }).getByRole("list", { name: "Thread" }).locator(":scope > li");

/** The exploration pooling from stated counts, which Run can run. */
const counted = () => computedCountsFixture({ mode: "stated" });

/** Opens the fixture's exploration in Python and confirms its studies. */
async function confirmed(page: Page, fixture = counted()) {
  const fake = createFake({ fixture });
  await open(page, fake);
  const canvas = page.getByRole("region", { name: "Canvas" });
  await canvas.getByRole("button", { name: "Confirm 3 studies as inputs" }).click();
  return { fake, canvas };
}

const NO_COUNTS = "Counts are not set, and the run pools from counts. Choose the events and the total under Your data.";

/** Confirms the studies and runs them. */
async function run(page: Page) {
  const { fake, canvas } = await confirmed(page);
  // Where the studies sit in the canvas's content, whatever it is scrolled to.
  const studiesAt = () =>
    canvas.getByRole("heading", { name: "Studies", level: 2 }).evaluate((heading) => {
      const scroller = heading.closest("section[aria-label='Canvas']")!;
      return heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    });
  const before = await studiesAt();
  await canvas.getByRole("button", { name: "Run", exact: true }).click();
  const shelf = canvas.getByRole("tablist", { name: "Results" });
  await expect(shelf.getByRole("tab", { name: /Result 1/ })).toContainText("Running");
  await expect(shelf.getByRole("progressbar", { name: "Result 1 progress" })).toBeVisible();
  expect(await studiesAt()).toBe(before);
  const chat = page.getByRole("complementary", { name: "Stats agent" });
  return { fake, canvas, shelf, chat };
}

test("Run starts the confirmed revision, its tab runs on the shelf, and the result arrives finished", async ({ page }) => {
  const { fake, canvas, shelf, chat } = await run(page);
  expect(fake.state().analyses.map((a) => [a.analysisSpecId, a.specRevision, a.sandbox])).toEqual([[SPEC, 1, "StatsPython"]]);
  // The run shows in the chat while it runs, open with its progress, and the composer stays live.
  const block = chat.getByRole("listitem", { name: "Run" });
  await expect(block).toContainText("Running · rev 1 · Python");
  await expect(block.getByRole("progressbar", { name: "Run progress" })).toBeVisible();
  await expect(chat.getByRole("textbox", { name: "Message the agent" })).toBeEnabled();

  fake.finish("Complete");
  await expect(block).toContainText("Run complete · rev 1 · Python");
  await expect(block.getByRole("button", { name: "Show run" })).toBeVisible();
  await expect(shelf.getByRole("tab", { name: /Result 1/ })).toContainText("OR 1.80 (1.30–2.40)");
  await expect(shelf.getByRole("progressbar")).toHaveCount(0);
  const result = canvas.getByRole("region", { name: "Result", exact: true });
  await expect(result.getByRole("group", { name: "Odds ratio 1.80, 95% CI 1.30 to 2.40" })).toBeVisible();
  await expect(result.getByText("Result 1 · Random effects (REML) · k = 3 · rev 1 · u1")).toBeVisible();
  await expect(result.getByText("Fewer than five studies were pooled.")).toBeVisible();
  await expect(result.getByRole("group", { name: "Forest plot" })).toBeVisible();
  await expect(result.getByRole("img", { name: `${NAMES.p1}: 1.80 (95% CI 1.10 to 2.90)` })).toBeVisible();
  await expect(result.getByRole("tab")).toHaveText(["Forest", "Heterogeneity", "Leave one out", "Data"]);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await result.getByRole("tab", { name: "Leave one out" }).click();
  await expect(result.getByRole("grid", { name: "Leave one out" })).toBeVisible();

  await expect(canvas.getByRole("heading", { name: "Your data" })).toHaveCount(0);
  await canvas.getByRole("group", { name: "Plan" }).getByRole("button", { name: "Show plan" }).click();
  await expect(canvas.getByRole("heading", { name: "Your data" })).toBeVisible();
  await expect(canvas.getByRole("heading", { name: "Agent's model" })).toBeVisible();
});

test("Run stays unavailable, and says why, while the plan has no steps", async ({ page }) => {
  const fixture = counted();
  const { canvas } = await confirmed(page, { ...fixture, specs: fixture.specs.map((spec) => ({ ...spec, plan: [] })) });
  await expect(canvas.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
  await expect(canvas.getByText("The plan has no steps yet.")).toBeVisible();
});

test("Run stays unavailable, and asks for studies, while the spec names none", async ({ page }) => {
  const fixture = counted();
  const specs = fixture.specs.map((spec) => ({ ...spec, comparability: { ...spec.comparability!, studies: [], exclusions: [] } }));
  await open(page, createFake({ fixture: { ...fixture, specs }, uncounted: true }));
  const canvas = page.getByRole("region", { name: "Canvas" });
  await canvas.getByRole("button", { name: "Confirm these rows as inputs" }).click();
  await expect(canvas.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
  await expect(canvas.getByText(NO_STUDY)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("while counts are not set", () => {
  /** Opens the studies' exploration, which sets no counts, and confirms its studies. */
  const withoutCounts = async (page: Page, fixture = studiesFixture()) => {
    const fake = createFake({ fixture });
    await open(page, fake, STUDIES);
    const canvas = page.getByRole("region", { name: "Canvas" });
    await canvas.getByRole("button", { name: "Confirm 3 studies as inputs" }).click();
    await expect(canvas.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
    await expect(canvas.getByText(NO_COUNTS)).toBeVisible();
    return { fake, canvas };
  };

  /** Presses Go to Counts by keyboard, and opens the Counts control it focuses. */
  const goToCounts = async (page: Page, canvas: Locator) => {
    await canvas.getByRole("button", { name: "Go to Counts" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvas.getByRole("region", { name: "Your data" }).getByRole("button", { name: /Counts Not set/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Events", { exact: true })).toBeVisible();
  };

  test("Run says why, and Go to Counts takes focus to the Counts control, which Enter opens", async ({ page }) => {
    const { canvas } = await withoutCounts(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
    await goToCounts(page, canvas);
  });

  test("Go to Counts first shows the plan a finished result folds", async ({ page }) => {
    const fixture = studiesFixture();
    const analyses = new FixtureBuilder().spec(STUDIES).analysis("a1", STUDIES, "Complete").build().analyses;
    const { canvas } = await withoutCounts(page, { ...fixture, analyses });
    await expect(canvas.getByRole("heading", { name: "Your data" })).toHaveCount(0);
    await goToCounts(page, canvas);
  });

  test("Go to Counts leaves the plan to fold once a running result finishes", async ({ page }) => {
    const fixture = studiesFixture();
    const analyses = new FixtureBuilder().spec(STUDIES).analysis("a1", STUDIES, "Running").build().analyses;
    const { fake, canvas } = await withoutCounts(page, { ...fixture, analyses });
    await goToCounts(page, canvas);
    fake.finish("Complete");
    await expect(canvas.getByRole("heading", { name: "Your data" })).toHaveCount(0);
  });
});

test.describe("when the server refuses the run", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis`] });

  test("Run's notice says the refusal's reason", async ({ page }) => {
    const { canvas } = await confirmed(page);
    await page.route(`**${api}/topic/t1/analysis`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: "analysis_invalid", error: "the revision's plan has no steps" }) })
        : route.fallback(),
    );
    await canvas.getByRole("button", { name: "Run", exact: true }).click();
    await expect(canvas.getByText("The run could not start: the revision's plan has no steps.")).toBeVisible();
  });
});

test("a failed run says its error on the canvas, and its tab says it failed", async ({ page }) => {
  const { fake, canvas, shelf, chat } = await run(page);

  fake.finish("Failed");
  await expect(chat.getByRole("listitem", { name: "Run" })).toContainText("Run failed · rev 1 · Python: The fit did not converge.");
  await expect(shelf.getByRole("tab", { name: /Result 1/ })).toContainText("Failed");
  await expect(canvas.getByRole("region", { name: "Result", exact: true }).getByText("Result 1 failed: The fit did not converge.")).toBeVisible();
  await expect(canvas.getByRole("heading", { name: "Your data" })).toBeVisible();
});

test("studies that do not pool are a result: why, and what would unblock them, with no plot or tabs", async ({ page }) => {
  const { fake, canvas } = await run(page);

  fake.finish("NotPoolable");
  const result = canvas.getByRole("region", { name: "Result", exact: true });
  await expect(result.getByText("Not poolable", { exact: true })).toBeVisible();
  await expect(result.getByText("Fewer than two studies remain.")).toBeVisible();
  await expect(result.getByText("To pool them: Include a second study.")).toBeVisible();
  await expect(result.getByRole("group", { name: "Forest plot" })).toHaveCount(0);
  await expect(result.getByRole("tab")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a run's block keeps its place above a later message after a reload, and shows to another member", async ({ page, browser, baseURL }) => {
  const { fake, chat } = await run(page);
  await chat.getByRole("textbox", { name: "Message the agent" }).fill("Which model ran?");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(entries(page).nth(1)).toHaveText("Which model ran?");
  await expect(entries(page).nth(0)).toHaveAccessibleName("Run");

  await page.reload();
  await expect(entries(page).nth(0)).toHaveAccessibleName("Run");
  await expect(entries(page).nth(0)).toContainText("Running · rev 1 · Python");
  await expect(entries(page).nth(1)).toHaveText("Which model ran?");

  const other = await browser.newContext({ baseURL });
  try {
    const member = await other.newPage();
    await stubApi(member, new URL(baseURL!).origin, true, true);
    await open(member, fake);
    await expect(entries(member).nth(0)).toHaveAccessibleName("Run");
    await expect(entries(member).nth(1)).toHaveText("Which model ran?");
  } finally {
    await other.close();
  }
});

test("a run that ends after a later message marks its end there, which goes back to its block", async ({ page }) => {
  const { fake, shelf, chat } = await run(page);
  await chat.getByRole("textbox", { name: "Message the agent" }).fill("Which model ran?");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(entries(page).nth(1)).toHaveText("Which model ran?");

  fake.finish("Complete");
  const ended = chat.getByRole("listitem", { name: "Run ended" });
  await expect(ended).toContainText("Run complete · rev 1 · Python");
  await expect(entries(page).nth(2)).toHaveAccessibleName("Run ended");
  await ended.getByRole("button", { name: "Go to run" }).click();
  const block = chat.getByRole("listitem", { name: "Run", exact: true });
  await expect(block).toBeFocused();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByRole("region", { name: "Canvas" }).getByRole("button", { name: "Run", exact: true }).click();
  await expect(shelf.getByRole("tab", { name: /Result 2/ })).toContainText("Running");
  fake.finish("Failed");
  await expect(shelf.getByRole("tab", { name: /Result 2/ })).toHaveAttribute("aria-selected", "true");
  await block.first().getByRole("button", { name: "Open result" }).click();
  await expect(shelf.getByRole("tab", { name: /Result 1/ })).toHaveAttribute("aria-selected", "true");
});
