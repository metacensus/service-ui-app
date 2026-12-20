import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, vocabulary = "") => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary });
const entry = (id: string, label: string) => ({ id, label, status: "Active", scope: "", excludes: "", aliases: [], broader: "", components: [], attributes: [] });
const term = (id: string) => ({ kind: "Term", term: { vocabulary: "dose.route", id, printed: "" } });

// The child is listed before its parent, and a root follows both.
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [],
  papers: [{ paperId: "p1", publicationFileId: "f1", inputSha256: "" }],
  frames: [{ version: "v1", sha256: "", entities: [
    { name: "dose", parent: "study_arm", key: ["dose_id"], fields: [field("dose_id"), field("route_id", "dose.route")] },
    { name: "study_arm", parent: "", key: ["arm_id"], fields: [field("arm_id")] },
    { name: "site", parent: "", key: ["site_id"], fields: [field("site_id")] },
  ] }],
};
const vocabulary = {
  id: "dose.route", topicId: "t1", runId: "r1", name: "dose.route", version: "v001", sha256: "", closed: true, authority: "",
  entries: [entry("oral", "Oral"), entry("iv", "Intravenous")], retired: [],
};
const cell = (field: string, ...values: unknown[]) => ({ field, values, evidenceKeys: [] });
const text = (text: string) => ({ kind: "Text", text });
const result = {
  id: "res1", topicId: "t1", runId: "r1", paperId: "p1", schemaVersion: "v1", evidence: [],
  rows: [
    { entity: "study_arm", key: "a1", parentKey: "", cells: [cell("arm_id", text("arm-one"))] },
    { entity: "dose", key: "d1", parentKey: "a1", cells: [cell("dose_id", text("dose-oral")), cell("route_id", term("oral"))] },
    { entity: "dose", key: "d2", parentKey: "a1", cells: [cell("dose_id", text("dose-iv")), cell("route_id", term("iv"))] },
    { entity: "dose", key: "d3", parentKey: "a1", cells: [cell("dose_id", text("dose-both")), cell("route_id", term("iv"), term("oral"))] },
  ],
};

/** Serves the run, counting each read of the run list and of its vocabularies. */
const serve = async (page: Page) => {
  const reads = { runs: 0, vocabularies: 0 };
  await page.route(`**${api}/topic/t1/run`, (route) => {
    reads.runs++;
    return route.fulfill(json({ items: [run] }));
  });
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => {
    reads.vocabularies++;
    return route.fulfill(json({ items: [vocabulary] }));
  });
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "v1", rows: 4 }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ id: "p1", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: { id: "pub1", title: "A synthetic paper", published: "", authors: [] } }] })),
  );
  return reads;
};

test.describe("Schema", () => {
  test("lists the run's entities by title in tree order, a child indented, and reads the run and its vocabularies once", async ({ page }) => {
    const reads = await serve(page);
    await page.goto("/topics/t1/topic-review/schema");
    const groups = page.locator("button[data-group]");
    await expect(groups).toHaveText(["Study Arm", "Dose", "Site"]);
    expect(await groups.evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-group")))).toEqual(["study_arm", "dose", "site"]);
    await expect(page.locator('button[data-group="study_arm"]')).toHaveCSS("margin-left", "0px");
    await expect(page.locator('button[data-group="dose"]')).toHaveCSS("margin-left", "16px");

    await page.locator('button[data-group="dose"]').click();
    await expect(page.locator("button[data-label]")).toHaveText(["Oral 1 paper", "Intravenous 1 paper"]);
    expect(reads).toEqual({ runs: 1, vocabularies: 1 });
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("a group whose fields hold no vocabulary shows its schema fields and no labels", async ({ page }) => {
    await serve(page);
    await page.goto("/topics/t1/topic-review/schema");
    await page.locator('button[data-group="site"]').click();
    const diagram = page.getByTestId("schema-diagram");
    await expect(diagram.getByRole("heading", { level: 2 })).toHaveText(["Schema fields"]);
    await expect(page.locator("button[data-label]")).toHaveCount(0);
    await expect(page.locator("button[data-field]")).toHaveCount(1);
  });
});

test.describe("Data", () => {
  test("offers the run's entities by title in tree order, then Paper, and a group's entries as its categories", async ({ page }) => {
    const reads = await serve(page);
    await page.goto("/topics/t1/topic-review/data?mode=table");
    const groups = page.getByRole("group", { name: "Schema group" });
    await expect(groups.locator("label")).toHaveText(["Study Arm", "Dose", "Site", "Paper"]);
    await expect(groups.getByRole("radio", { name: "Study Arm" })).toBeChecked();

    await groups.getByText("Dose").click();
    await expect(page.getByRole("button", { name: /^(Oral|Intravenous)\b/ })).toHaveText([/^Oral/, /^Intravenous/]);
    await page.getByRole("button", { name: /^Oral/ }).click();
    await expect(groups.getByRole("radio", { name: "Dose · 1" })).toBeChecked();

    await expect(page.getByRole("button", { name: /^Remove Oral/ })).toBeVisible();
    // The paper's findings hold the entry, so it is listed.
    await expect(page.getByRole("heading", { name: "1 paper" })).toBeVisible();
    await expect(page.getByText("No papers contain any of the selection.")).toHaveCount(0);

    await groups.getByText("Paper", { exact: true }).click();
    await page.getByRole("combobox", { name: "Add a paper" }).click();
    await page.getByRole("option", { name: /n\.d\.\sA synthetic paper/ }).click();
    await expect(page.getByText(/n\.d\.\sA synthetic paper/).first()).toBeVisible();
    expect(reads).toEqual({ runs: 1, vocabularies: 1 });
  });

  test.describe("when the vocabularies are not served", () => {
    test.use({ tolerated: [`${api}/topic/t1/run/r1/vocabulary`] });

    test("says no data is available", async ({ page }) => {
      await serve(page);
      await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill({ status: 500, body: "boom" }));
      await page.goto("/topics/t1/topic-review/data?mode=table&terms=Paper%7Cp1&group=dose");
      await expect(page.getByText("No extracted data is available for this topic yet.")).toBeVisible({ timeout: 15_000 });
    });
  });
});
