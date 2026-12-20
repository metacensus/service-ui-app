import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, test } from "./app";
import { expectClearLines, readDiagram } from "./schemaLines";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, vocabulary = "") => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary });
const entry = (id: string, label: string) => ({ id, label, status: "Active", scope: "", excludes: "", aliases: [] as string[], broader: "", components: [], attributes: [] });
const vocabulary = (name: string, entries: ReturnType<typeof entry>[]) => ({
  id: name, topicId: "t1", runId: "r1", name, version: "v001", sha256: "", closed: true, authority: "", entries, retired: [],
});

const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], papers: [], pins: [],
  frames: [{ version: "v1", sha256: "", entities: [
    { name: "batch", parent: "", key: ["batch_id"], fields: [field("batch_id"), field("material_id", "batch.material"), field("grade_id", "batch.grade"), field("source_id", "batch.source")] },
  ] }],
};

test("a group's labels sit under a heading per vocabulary, one with no entries saying so", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
    route.fulfill(
      json({
        items: [
          vocabulary("batch.material", [entry("clay", "Clay"), entry("glass", "Glass")]),
          vocabulary("batch.grade", [entry("low", "Low")]),
          vocabulary("batch.source", []),
        ],
      }),
    ),
  );
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-group="batch"]').click();

  const diagram = page.getByTestId("schema-diagram");
  await expect(diagram.getByRole("heading", { level: 3 })).toHaveText([
    "batch.material · 0 of 2 in use",
    "batch.grade · 0 of 1 in use",
    "batch.source · no entries",
  ]);
  await expect(page.locator("button[data-label]")).toHaveCount(3);
  await expect(diagram.getByRole("heading", { level: 2, name: "Schema fields" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

const term = (id: string) => ({ kind: "Term", term: { vocabulary: "batch.material", id, printed: "" } });
const resultOf = (id: string, paperId: string, materials: string[]) => ({
  id, topicId: "t1", runId: "r1", paperId, schemaVersion: "v1", evidence: [],
  rows: materials.map((material, i) => ({
    entity: "batch", key: `b${i}`, parentKey: "",
    cells: [{ field: "batch_id", values: [{ kind: "Text", text: `b${i}` }], evidenceKeys: [] }, { field: "material_id", values: [term(material)], evidenceKeys: [] }],
  })),
});

test("a long vocabulary leads with the labels papers use and their counts, holds the rest back, and is searched", async ({ page }) => {
  const entries = Array.from({ length: 20 }, (_, i) => ({ ...entry(`m${i}`, `Material ${i}`), aliases: i === 9 ? ["Stuff"] : [] }));
  const results = [resultOf("res1", "p1", ["m3", "m1"]), resultOf("res2", "p2", ["m3"])];
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
    route.fulfill(json({ items: [vocabulary("batch.material", entries), vocabulary("batch.grade", []), vocabulary("batch.source", [])] })),
  );
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: "v1", rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-group="batch"]').click();

  const diagram = page.getByTestId("schema-diagram");
  await expect(diagram.getByRole("heading", { level: 3 }).first()).toHaveText("batch.material · 2 of 20 in use");
  await expect(page.locator("button[data-label]")).toHaveText(["Material 3 2", "Material 1 1"]);
  await expect(page.locator('button[data-label="batch.material:m3"]')).toHaveAccessibleName("Material 3 2 papers");
  const rest = diagram.getByRole("button", { name: "Show 18 unused" });
  await expect(rest).toHaveAttribute("aria-expanded", "false");
  expect((await axe(page).analyze()).violations).toEqual([]);
  const closed = await readDiagram(page);
  expectClearLines(closed.lines, closed.boxes);

  await rest.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("button[data-label]")).toHaveCount(20);
  expect((await axe(page).analyze()).violations).toEqual([]);
  const opened = await readDiagram(page);
  expectClearLines(opened.lines, opened.boxes);
  await rest.click();

  await page.locator('button[data-label="batch.material:m1"]').click();
  await page.getByRole("searchbox", { name: "Search labels" }).fill("stuff");
  await expect(diagram.getByRole("heading", { level: 3 }).first()).toHaveText("batch.material · 1 match");
  await expect(page.locator("button[data-label]")).toHaveText(["Material 9", "Material 1 1"]);
  await page.locator('button[data-label="batch.material:m9"]').click();
  await expect(page.getByTestId("schema-label-detail")).toContainText("Stuff");
  await expect(page.getByTestId("schema-label-detail")).toContainText("No paper read uses this label.");
  expect((await axe(page).analyze()).violations).toEqual([]);
  const searched = await readDiagram(page);
  expectClearLines(searched.lines, searched.boxes);
});
