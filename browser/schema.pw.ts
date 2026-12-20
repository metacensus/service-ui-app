import { apiPrefix as api } from "@metacensus/library-api";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { runLabel } from "../src/features/extraction/runModel";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const field = (name: string, vocabulary = "") => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary });
const run = {
  id: "r1",
  recorded: "2026-12-01T00:00:00Z",
  topicId: "t1",
  name: "run-1",
  userId: "u1",
  roles: [],
  papers: [],
  pins: [],
  frames: [
    {
      version: "v1",
      sha256: "",
      entities: [
        { name: "batch", parent: "", key: ["batch_id"], fields: [field("batch_id"), field("material_id", "batch.material"), field("note")] },
        { name: "trial", parent: "batch", key: ["trial_id"], fields: [field("trial_id"), field("phase")] },
      ],
    },
  ],
};

const entry = (id: string, label: string) => ({ id, label, status: "Active", scope: "", excludes: "", aliases: [], broader: "", components: [], attributes: [] });
const material = {
  id: "voc1",
  topicId: "t1",
  runId: "r1",
  name: "batch.material",
  version: "v001",
  sha256: "",
  closed: false,
  authority: "",
  entries: [entry("clay", "Clay"), entry("glass", "Glass"), entry("sand", "Sand")],
  retired: [{ oldId: "mud", reason: "duplicate", version: "v001", replacedBy: "clay", consider: [], targetField: "", migrationRule: "" }],
};

const value = { text: "", number: "", flag: false, missing: "" };
const term = (id: string, printed: string) => ({ ...value, kind: "Term", term: { vocabulary: "batch.material", id, printed } });
const missing = { ...value, kind: "Missing", missing: "not_stated" };
const material_id = (...values: unknown[]) => [{ field: "material_id", values, evidenceKeys: [] }];

// Clay is printed "clay" twice, "Clay" once, "mud" (a retired id) once, and once with no printed label.
const cellsOf: Record<string, unknown[][]> = {
  p1: [[term("clay", "clay")], [term("clay", "Clay")]],
  p2: [[term("clay", "clay")], [term("mud", "mud")], [term("glass", "")]],
  p3: [[term("clay", "")], [missing], [term("", "slurry")]],
  p4: [[term("clay", "clay")]],
  p5: [[term("clay", "clay")]],
};

const stubRun = async (page: Page, vocabularies: (() => ReturnType<typeof json>) | null = null) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: Object.keys(cellsOf).map((paperId) => ({ id: `res-${paperId}`, paperId, schemaVersion: "v1", rows: 1 })) })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/*`, (route) => {
    const paperId = new URL(route.request().url()).pathname.split("res-").pop()!;
    return route.fulfill(
      json({
        id: `res-${paperId}`,
        topicId: "t1",
        runId: "r1",
        paperId,
        schemaVersion: "v1",
        evidence: [],
        rows: cellsOf[paperId].map((values, i) => ({ entity: "batch", key: `${paperId}-${i}`, parentKey: "", cells: material_id(...values) })),
      }),
    );
  });
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
    route.fulfill(vocabularies ? vocabularies() : json({ items: [material] })),
  );
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(
      json({
        items: Object.keys(cellsOf).map((id) => ({ id, topicId: "t1", publicationId: `pub-${id}`, authorId: "u1", publication: { id: `pub-${id}`, title: `Synthetic study ${id}`, published: "", authors: [] } })),
      }),
    ),
  );
};

test("the page names the run it reads, and when it was recorded", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.getByText(`Run: ${runLabel(run)}`, { exact: true })).toBeVisible();
});

test("a label lists the forms its cells were printed as, most cells first", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-group="batch"]').click();
  await expect(page.getByText("Counting values")).toHaveCount(0);
  await page.locator('button[data-label="batch.material:clay"]').click();

  const forms = page.getByTestId("reported-forms");
  await expect(forms.getByRole("heading", { name: "Reported forms" })).toBeVisible();
  await expect(forms.getByRole("listitem")).toHaveText([
    /^clay.*n\.d\.\sSynthetic study p1.*n\.d\.\sSynthetic study p2.*n\.d\.\sSynthetic study p4.*and 1 more\s*4 cells$/,
    /^Clay.*n\.d\.\sSynthetic study p1.*1 cell$/,
    /^mud.*n\.d\.\sSynthetic study p2.*1 cell$/,
    /^printed form not recorded.*n\.d\.\sSynthetic study p3.*1 cell$/,
  ]);
  expect((await axe(page).analyze()).violations).toEqual([]);

  // A label no cell names says so.
  await page.locator('button[data-label="batch.material:sand"]').click();
  await expect(forms.getByText("No paper read uses this label.")).toBeVisible();
});

test("a form's papers open on hover or focus and stay open once clicked", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-group="batch"]').click();
  await page.locator('button[data-label="batch.material:clay"]').click();

  const trigger = page.locator('button[data-papers="clay"]');
  const popover = page.getByRole("dialog", { name: "Reported in 4 papers" });
  await expect(trigger).toHaveText("and 1 more");
  await expect(popover).toBeHidden();

  await trigger.hover();
  await expect(popover.getByText("Reported in 4 papers")).toBeVisible();
  await expect(popover.getByRole("listitem")).toHaveText([/n\.d\.\sSynthetic study p1/, /n\.d\.\sSynthetic study p2/, /n\.d\.\sSynthetic study p4/, /n\.d\.\sSynthetic study p5/]);
  await page.mouse.move(5, 5);
  await expect(popover).toBeHidden();

  await trigger.focus();
  await expect(popover).toBeVisible();
  await trigger.blur();
  await expect(popover).toBeHidden();

  await trigger.click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  await expect(popover).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  // Escape closes the popover and leaves the label selected.
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(page.getByTestId("reported-forms")).toBeVisible();
});

test("a concern flag is kept in this browser for that printed form alone", async ({ page }) => {
  await stubRun(page);
  const writes: string[] = [];
  page.on("request", (request) => {
    // The session's refresh is the one write the page makes.
    if (request.method() !== "GET" && request.url().includes(api) && !request.url().endsWith("/refresh"))
      writes.push(request.url());
  });
  const open = async () => {
    await page.goto("/topics/t1/topic-review/schema");
    await page.locator('button[data-group="batch"]').click();
    await page.locator('button[data-label="batch.material:clay"]').click();
  };
  const flag = (printed: string) => page.locator(`button[data-flag="${printed}"]`);
  const editor = page.getByLabel("Concern about this standardized mapping");

  await open();
  // A form with no printed label has nothing to flag.
  await expect(page.locator('li[data-form=""] button[data-flag]')).toHaveCount(0);
  await expect(flag("clay")).toHaveAccessibleName("Flag concern about clay");

  // Escape closes the editor and leaves the label selected.
  await flag("clay").click();
  await expect(editor).toBeVisible();
  await editor.press("Escape");
  await expect(editor).toBeHidden();
  await expect(flag("clay")).toBeFocused();
  await expect(page.getByTestId("reported-forms")).toBeVisible();

  await flag("clay").click();
  await expect(page.getByTestId("concern-local-note")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
  // A blank note saves nothing.
  await editor.fill("  ");
  await page.getByRole("button", { name: "Save concern" }).click();
  await expect(editor).toBeVisible();
  await editor.fill("A pigment, not a material.");
  await page.getByRole("button", { name: "Save concern" }).click();
  await expect(editor).toBeHidden();
  await expect(flag("clay")).toBeFocused();
  await expect(flag("clay")).toHaveAccessibleName("Edit concern for clay");
  await expect(flag("Clay")).toHaveAccessibleName("Flag concern about Clay");

  // It outlasts a reload, and only this run's, label's and form's flag shows it.
  await open();
  await expect(flag("clay")).toHaveAccessibleName("Edit concern for clay");
  await expect(flag("Clay")).toHaveAccessibleName("Flag concern about Clay");
  await page.locator('button[data-label="batch.material:glass"]').click();
  await expect(page.locator("button[data-flag]")).toHaveCount(0);
  await page.locator('button[data-label="batch.material:clay"]').click();

  await flag("clay").click();
  await expect(editor).toHaveValue("A pigment, not a material.");
  await page.getByRole("button", { name: "Remove flag" }).click();
  await expect(flag("clay")).toBeFocused();
  await expect(flag("clay")).toHaveAccessibleName("Flag concern about clay");

  // Saving a blank note over a saved one removes it too.
  await flag("clay").click();
  await editor.fill("Again.");
  await page.getByRole("button", { name: "Save concern" }).click();
  await flag("clay").click();
  await editor.fill(" ");
  await page.getByRole("button", { name: "Save concern" }).click();
  await expect(flag("clay")).toHaveAccessibleName("Flag concern about clay");
  await expect(flag("clay")).toBeFocused();
  await open();
  await expect(flag("clay")).toHaveAccessibleName("Flag concern about clay");

  expect(writes).toEqual([]);
});

test.describe("a failed vocabulary read", () => {
  test.use({ tolerated: [`${api}/topic/t1/run/r1/vocabulary`] });

  test("leaves the fields and says the labels could not be read", async ({ page }) => {
    await stubRun(page, () => json({ error: "refused", code: "forbidden" }, 403));
    await page.goto("/topics/t1/topic-review/schema");
    await page.locator('button[data-group="batch"]').click();
    await expect(page.getByRole("heading", { name: "batch.material · labels could not be read" })).toBeVisible();
    await expect(page.getByText("no entries")).toHaveCount(0);
    await expect(page.locator('button[data-field="material_id"]')).toBeVisible();
    await expect(page.locator("button[data-label]")).toHaveCount(0);

    // Counts stay keyed by label id: clay is one value however it was printed.
    await page.locator('button[data-field="material_id"]').click();
    const stats = page.getByTestId("schema-field-stats");
    await expect(stats.getByRole("listitem")).toHaveText(["clay6", "glass1", "mud1", "slurry1"]);
    await expect(stats.getByText("Distinct values").locator("..").locator("dd")).toHaveText("4");
  });
});

test("the page has one h1, naming it, and a heading order axe accepts", async ({ page }) => {
  await stubRun(page);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-group="batch"]').click();
  await page.locator('button[data-label="batch.material:clay"]').click();
  await expect(page.getByTestId("reported-forms").getByRole("heading", { name: "Reported forms" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Schema"]);
  const outline = await new AxeBuilder({ page }).withRules(["heading-order", "page-has-heading-one"]).analyze();
  expect(outline.violations).toEqual([]);
});
