import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "" });
const arm = { name: "arm", parent: "", key: ["label"], fields: [field("label")] };
const dose = { name: "dose", parent: "arm", key: [], fields: [field("amount")] };

const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [],
  papers: ["p1", "p2", "p3"].map((paperId) => ({ paperId, publicationFileId: "f1", inputSha256: "" })),
  frames: [
    { version: "s001", sha256: "sha256:11fa67f990", entities: [arm] },
    { version: "s002", sha256: "sha256:3f9a1c7e55", entities: [arm, dose] },
  ],
};
const cell = (field: string, text: string) => ({ field, values: [{ kind: "Text", text }], evidenceKeys: [] });
const row = (entity: string, key: string, parentKey: string, field: string) => ({ entity, key, parentKey, cells: [cell(field, key)] });
const results = [
  { id: "res1", paperId: "p1", schemaVersion: "s001", rows: [row("arm", "a1", "", "label"), row("arm", "a2", "", "label")] },
  { id: "res2", paperId: "p2", schemaVersion: "s002", rows: [row("arm", "a1", "", "label"), row("dose", "d1", "a1", "amount"), row("dose", "d2", "a1", "amount")] },
  { id: "res3", paperId: "p3", schemaVersion: "s002", rows: [row("arm", "a1", "", "label")] },
].map((result) => ({ ...result, topicId: "t1", runId: "r1", evidence: [] }));

test("Schema counts each frame's rows under the frame its results name", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: ["p1", "p2", "p3"].map((id) => ({ id, topicId: "t1", publicationId: `pub-${id}`, authorId: "u1", publication: { id: `pub-${id}`, title: `Paper ${id}`, published: "", authors: [] } })) })),
  );

  await page.goto("/topics/t1/topic-review/schema");
  const frames = page.getByRole("group", { name: "Schema" });
  await expect(frames.getByRole("radio")).toHaveCount(2);
  await expect(frames.getByRole("radio", { name: "s002 · 3f9a1c7e · 2" })).toBeChecked();
  await expect(page.locator("button[data-group]")).toHaveText(["Arm", "Dose"]);

  await page.locator('button[data-group="dose"]').click();
  await page.locator("button[data-field]").click();
  await expect(page.getByTestId("schema-field-stats")).toContainText("1 of 2");

  await frames.getByText("s001 · 11fa67f9 · 1").click();
  await expect(frames.getByRole("radio", { name: "s001 · 11fa67f9 · 1" })).toBeChecked();
  await expect(page.locator("button[data-group]")).toHaveText(["Arm"]);
  await page.locator('button[data-group="arm"]').click();
  await page.locator("button[data-field]").click();
  await expect(page.getByTestId("schema-field-stats")).toContainText("1 of 1");

  await page.getByText("1 paper", { exact: true }).click();
  await expect(page.getByTestId("schema-frames").getByRole("link")).toHaveCount(1);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
