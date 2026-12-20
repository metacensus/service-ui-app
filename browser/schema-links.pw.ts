import { apiPrefix as api } from "@metacensus/library-api";
import { expect, test } from "./app";
import { expectClearLines, readDiagram, touches } from "./schemaLines";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, vocabulary = "") => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary });
const entry = (id: string) => ({ id, label: id, status: "Active", scope: "", excludes: "", aliases: [], broader: "", components: [], attributes: [] });
const vocabulary = (name: string, ids: string[]) => ({
  id: name, topicId: "t1", runId: "r1", name, version: "v001", sha256: "", closed: true, authority: "", entries: ids.map(entry), retired: [],
});

const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], papers: [], pins: [],
  frames: [{ version: "v1", sha256: "", entities: [
    { name: "batch", parent: "", key: ["batch_id"], fields: [field("batch_id"), field("material_id", "batch.material"), field("grade_id", "batch.grade"), field("note")] },
    { name: "trial", parent: "batch", key: ["trial_id"], fields: [field("trial_id")] },
  ] }],
};

for (const width of [800, 1280]) {
  test(`at ${width}px, a group's lines run only through the gutter and the gaps between rows`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
    await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [] })));
    await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) =>
      route.fulfill(json({ items: [vocabulary("batch.material", ["clay", "glass", "sand", "stone", "metal"]), vocabulary("batch.grade", ["low", "mid", "high"])] })),
    );
    await page.goto("/topics/t1/topic-review/schema");
    await page.locator('button[data-group="batch"]').click();
    await page.locator('button[data-label="batch.material:clay"]').click();
    await expect(page.getByTestId("schema-label-detail")).toBeVisible();
    // Eight labels and four fields, one line each, and one from the selected label to its detail.
    await expect(page.locator('[data-testid="normalization-links"] path')).toHaveCount(13);

    const diagram = await readDiagram(page);
    expectClearLines(diagram.lines, diagram.boxes);
    expect(Math.min(...diagram.nodes.map((node) => node.left)) - diagram.group.right).toBeGreaterThanOrEqual(50);

    // Across the 1051px step the columns move, and every node is still where a line ends.
    await page.setViewportSize({ width: width < 1051 ? 1100 : 860, height: 1000 });
    await expect
      .poll(async () => {
        const { lines, nodes } = await readDiagram(page);
        return nodes.every((node) => lines.some(({ ends: [, end] }) => touches(end, node)));
      })
      .toBe(true);
    const resized = await readDiagram(page);
    expectClearLines(resized.lines, resized.boxes);
  });
}
