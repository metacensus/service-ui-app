import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, over: Record<string, unknown> = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", ...over });
const reader = (name: string, printedField: string, vocabulary: string) => field(name, { mode: "read", printedField, vocabulary });
const entry = (id: string, label: string, scope = "", excludes = "") => ({ id, label, status: "Active", scope, excludes, aliases: [], broader: "", components: [], attributes: [] });
const vocabulary = (name: string, entries: unknown[], retired: unknown[] = []) => ({
  id: name, topicId: "t1", runId: "r1", name, version: "v001", sha256: "", closed: true, authority: "", entries, retired,
});

const sample = {
  name: "sample", parent: "", key: ["sample_id"],
  fields: [
    field("sample_id"),
    field("label_printed"),
    reader("label", "label_printed", "labels"),
    reader("label_alt", "label_printed", "labels"),
    field("size_printed"),
    reader("size", "size_printed", "sizes"),
    // Read in no row: its box waits in the Field column's foot.
    reader("size_alt", "size_printed", "sizes"),
  ],
};
// A second table, for a drawer to move to.
const site = { name: "site", parent: "", key: ["site_id"], fields: [field("site_id")] };
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: ["p1", "p2"].map((paperId) => ({ paperId, publicationFileId: "f1", inputSha256: "" })),
  frames: [{ version: "s001", sha256: "sha256:11fa67f990", entities: [sample, site] }],
};
const vocabularies = [
  // "old" was retired in favour of "a", so its printed wording is read into Alpha.
  // Alpha has a scope and an excludes; Beta has neither.
  vocabulary("labels", [entry("a", "Alpha", "Every alpha grade.", "Beta grades."), entry("b", "Beta")], [{ oldId: "old", reason: "duplicate", version: "v001", replacedBy: "a", candidates: [] }]),
  vocabulary("sizes", [entry("s", "Small")]),
];

const text = (value: string) => ({ kind: "Text", text: value, number: "", flag: false, missing: "" });
const term = (vocabularyName: string, id: string, printed: string) => ({ ...text(""), kind: "Term", term: { vocabulary: vocabularyName, id, printed } });
const missing = { ...text(""), kind: "Missing", missing: "not_reported" };
const cell = (name: string, ...values: unknown[]) => ({ field: name, values, evidenceKeys: [], derivations: [] });
const row = (key: string, ...cells: unknown[]) => ({ entity: "sample", key, parentKey: "", cells });
const result = (id: string, paperId: string, ...rows: unknown[]) => ({ id, paperId, topicId: "t1", runId: "r1", schemaVersion: "s001", evidence: [], rows });

// Two fields read "grade 3" in one row; a retired id folds into Alpha; a wording is read from the printed field where the reader holds no term; a request is still waiting.
const results = [
  result(
    "res1", "p1",
    row("r1", cell("label_printed", text("grade 3")), cell("label", term("labels", "a", "grade 3")), cell("label_alt", term("labels", "b", "grade 3"))),
    row("r2", cell("label", term("labels", "old", "old alpha")))
  ),
  result(
    "res2", "p2",
    row("r3", cell("label_printed", text("grade 4")), cell("label", missing)),
    row("r4", cell("size_printed", text("tiny")), cell("size", term("sizes", "", "tiny")))
  ),
];
// Three hundred distinct wordings, each read into the one field.
const many = [result("res1", "p1", ...Array.from({ length: 300 }, (_, i) => row(`n${i}`, cell("label", term("labels", "a", `wording ${i}`)))))];

// Three hundred distinct values, each read by the one field from the one wording.
const manyValues = [result("res1", "p1", ...Array.from({ length: 300 }, (_, i) => row(`n${i}`, cell("label", term("labels", `v${i}`, "same wording")))))];

const serve = async (page: Page, served: ReturnType<typeof result>[], held = run) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [held] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: vocabularies })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: served.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const one of served) await page.route(`**${api}/topic/t1/run/r1/result/${one.id}`, (route) => route.fulfill(json(one)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: ["p1", "p2"].map((id) => ({ id, topicId: "t1", publicationId: `pub-${id}`, authorId: "u1", publication: { id: `pub-${id}`, title: `Paper ${id}`, published: "", authors: [] } })) })),
  );
};

const open = async (page: Page, served = results, held = run) => {
  await serve(page, served, held);
  await page.goto("/topics/t1/topic-review/schema");
  await page.locator('button[data-table="sample"]').click();
  await expect(page.getByTestId("mapping-graph")).toBeVisible();
};
const graph = (page: Page) => page.getByTestId("mapping-graph");
const node = (page: Page, key: string) => graph(page).locator(`[data-node="${key}"]`);
const box = (page: Page, key: string) => graph(page).locator(`[data-box="${key}"]`);
const entryOf = (page: Page, name: string) => page.getByTestId("table-drawer").locator(`[data-entry="${name}"]`);
const states = (page: Page) => graph(page).locator("[data-node]").evaluateAll((els) => Object.fromEntries(els.map((el) => [el.getAttribute("data-node"), el.getAttribute("data-state")])));
const pointedKeys = (page: Page) => graph(page).locator('[data-pointed="true"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-node")).sort());
/** Every box's place within the graph, which never changes with a selection or a point. */
const places = (page: Page) =>
  graph(page).evaluate((root) => {
    const origin = root.getBoundingClientRect();
    return Object.fromEntries([...root.querySelectorAll("[data-node]")].map((el) => {
      const box = el.getBoundingClientRect();
      return [el.getAttribute("data-node"), [box.x - origin.x, box.y - origin.y, box.width, box.height]];
    }));
  });
const away = (page: Page) => page.getByTestId("table-drawer").getByRole("heading", { level: 2 }).hover();

test("the graph holds three columns titled in words with counts, no diamond, a quoted wording and boxes in each kind's tint", async ({ page }) => {
  await open(page);
  // The Field column counts its readers and its one band, the copied sample id.
  await expect(graph(page).locator("h3")).toHaveText(["Printed wording · 4 wordings", "Schema field · 5 fields", "Value read · 3 values"]);
  await expect(graph(page).getByText("read from", { exact: true })).toHaveCount(2);

  await expect(node(page, "f:label")).not.toContainText("◆");
  await expect(node(page, "f:label")).toHaveAccessibleName(/label/);
  await expect(node(page, "w:grade 3")).toContainText("“grade 3”");
  // The retired id folds into Alpha, read in two rows, in a box of its own.
  await expect(node(page, "v:labels:a")).toHaveText(/^Alpha\s*2 rows$/);
  expect(await box(page, "v:labels:a").evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe("0px");
  await expect(node(page, "v:sizes:?tiny")).toContainText("tiny");
  // The hourglass sits inside the button, hidden, for the button's preview to name.
  await expect(node(page, "v:sizes:?tiny").locator("svg[data-waiting]")).toBeVisible();
  await expect(node(page, "v:sizes:?tiny").locator("svg[data-waiting]")).toHaveAttribute("aria-hidden", "true");

  // Two fields read "grade 3" in one row, and the wording says so and runs a line to each.
  await expect(node(page, "w:grade 3")).toContainText("2 fields at once");
  await expect(graph(page).locator('[data-link="w:grade 3>f:label"], [data-link="w:grade 3>f:label_alt"]')).toHaveCount(2);
  await expect(graph(page).locator('[data-link="w:grade 3>f:label_alt"]')).toHaveAttribute("data-rows", "1");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

for (const width of [900, 1280, 1600]) test(`a field name of 40 or more characters is cut in its box and its list line, each named in full, and the columns stay side by side at ${width}`, async ({ page }) => {
  const long = "a_field_name_that_runs_on_well_past_forty_characters_and_more";
  const wide = { ...sample, fields: [...sample.fields, field("label_printed_long"), reader(long, "label_printed_long", "labels")] };
  const held = { ...run, frames: [{ ...run.frames[0], entities: [wide, site] }] };
  const served = [result("res1", "p1", row("r1", cell("label_printed_long", text("grade 3")), cell(long, term("labels", "a", "grade 3"))))];
  await page.setViewportSize({ width, height: 900 });
  await open(page, served, held);
  const list = entryOf(page, long);
  const inList = (await list.boundingBox())!;
  const inGraph = box(page, `f:${long}`);
  await expect(inGraph).toBeVisible();
  const right = (await graph(page).boundingBox())!;
  // The list ends before the graph begins.
  expect(right.x).toBeGreaterThan(inList.x + inList.width);
  const first = (await page.getByTestId("table-drawer").locator("[data-entry]").first().boundingBox())!;
  expect(Math.abs(right.y - first.y)).toBeLessThan(40);
  // Each box and line previews the field's whole name, on hover and on keyboard focus, while its text is cut.
  const whole = long.replaceAll("_", " ");
  const named = page.locator(".mc-preview [data-details] > span").first();
  const lines = [node(page, `f:${long}`), list];
  for (const line of lines) {
    await line.hover();
    await expect(named).toHaveText(whole);
    await away(page);
    await expect(page.locator(".mc-preview")).toHaveCount(0);
  }
  // A key press on the page puts React Aria in keyboard modality, so each focus that follows is a keyboard focus.
  await page.keyboard.press("q");
  for (const line of lines) {
    await line.focus();
    await expect(named).toHaveText(whole);
    await line.blur();
    await expect(page.locator(".mc-preview")).toHaveCount(0);
  }
  for (const line of lines) expect(await line.locator("span.truncate").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test("a box takes its kind's tint pair", async ({ page }) => {
  await open(page);
  await away(page);
  // Each role painted on a probe gives the colour the box should compute.
  const fill = (key: string, role: string) =>
    page.evaluate(
      ([selector, cls]) => {
        const probe = document.createElement("div");
        probe.className = cls!;
        document.body.append(probe);
        const expected = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return [getComputedStyle(document.querySelector(selector!)!).backgroundColor, expected];
      },
      [`[data-box="${key}"]`, `bg-mc-tint-${role}-fill`],
    );
  for (const [key, role] of [["w:grade 3", "blue"], ["f:label", "grey"], ["v:labels:a", "purple"]] as const) {
    const [actual, expected] = await fill(key, role);
    expect(actual).toBe(expected);
  }
  expect((await axe(page).analyze()).violations).toEqual([]);
});

for (const [side, served, hidden, counts] of [["Printed", many, "wording", [14, 301]], ["Value", manyValues, "value", [14, 301]]] as const)
test(`every line ends on the edge of its two boxes, at any width, with more than 12 on the ${side} side`, async ({ page }) => {
  await open(page, served);
  /** Each line's two ends, in the page, against the edge midpoints of the boxes or toggles they name. */
  const gaps = () =>
    graph(page).evaluate((root) => {
      const find = (key: string) => {
        const kind = key.startsWith("more:") ? key.slice(5) : "";
        return root.querySelector(kind ? `[data-more="${kind}"]` : `[data-box="${key}"]`)!;
      };
      return [...root.querySelectorAll<SVGPathElement>("[data-link]")].map((path) => {
        const [from, to] = path.getAttribute("data-link")!.split(">") as [string, string];
        const m = path.getScreenCTM()!;
        const at = (length: number) => {
          const p = path.getPointAtLength(length);
          return new DOMPoint(p.x, p.y).matrixTransform(m);
        };
        const a = find(from).getBoundingClientRect();
        const b = find(to).getBoundingClientRect();
        const start = at(0);
        const end = at(path.getTotalLength());
        return [Math.abs(start.x - a.right), Math.abs(start.y - (a.top + a.height / 2)), Math.abs(end.x - b.left), Math.abs(end.y - (b.top + b.height / 2))];
      });
    });
  for (const width of [900, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    for (const open of [false, true]) {
      if (open) await graph(page).locator(`[data-more=${hidden}]`).click();
      const drawn = await gaps();
      // Closed, twelve lines to boxes, one to the toggle, and the line of the other gap; open, one for each of the 300.
      expect(drawn.length).toBe(open ? counts[1] : counts[0]);
      for (const line of drawn) for (const off of line) expect(off).toBeLessThan(0.5);
    }
    // Close it again for the next width.
    await graph(page).locator(`[data-more=${hidden}]`).click();
  }
});

test("+n more opens every hidden item with a line of its own, and a path that runs into them marks the toggle", async ({ page }) => {
  await open(page, many);
  const wordings = graph(page).locator('[data-column="wording"]');
  const more = graph(page).locator("[data-more=wording]");
  await expect(more).toHaveText("+288 more wordings");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(wordings.locator("[data-box]")).toHaveCount(12);
  await expect(graph(page).locator('[data-link$=">f:label"]')).toHaveCount(13);
  await expect(graph(page).locator('[data-link="more:wording>f:label"]')).toHaveCount(1);

  await node(page, "f:label").click();
  await expect(more).toHaveAttribute("data-state", "path");
  await node(page, "f:label").click();

  const top = () => more.evaluate((el) => el.getBoundingClientRect().top - el.closest("[data-testid=mapping-graph]")!.getBoundingClientRect().top);
  const before = await top();
  await more.click();
  await expect(more).toHaveText("Show fewer");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  // It stays where the pointer is.
  expect(await top()).toBe(before);
  await expect(wordings.locator("[data-box]")).toHaveCount(300);
  await expect(graph(page).locator('[data-link$=">f:label"]')).toHaveCount(300);

  await more.click();
  await expect(wordings.locator("[data-box]")).toHaveCount(12);
  await expect(graph(page).locator('[data-link="more:wording>f:label"]')).toHaveCount(1);
});

test("a field read in no row waits in a foot, opens into a box with no line, and closes again", async ({ page }) => {
  await open(page);
  const foot = graph(page).locator("[data-empty=field]");
  await expect(node(page, "f:size_alt")).toHaveCount(0);
  await expect(foot).toHaveText("+2 fields with no rows");
  await expect(foot).toHaveAttribute("aria-expanded", "false");

  await foot.click();
  await expect(foot).toHaveText("Hide fields with no rows");
  await expect(box(page, "f:size_alt")).toBeVisible();
  await expect(graph(page).locator('[data-link$=">f:size_alt"], [data-link^="f:size_alt>"]')).toHaveCount(0);
  await expect(node(page, "f:size_alt")).toHaveAttribute("data-state", "normal");
  expect((await axe(page).analyze()).violations).toEqual([]);

  await foot.click();
  await expect(node(page, "f:size_alt")).toHaveCount(0);
});

test("the kind icons are named in their button's preview, in the list and on a waiting value", async ({ page }) => {
  await open(page);
  const kind = page.locator(".mc-preview [data-details-kind]");
  await entryOf(page, "label").locator("svg").hover();
  await expect(kind).toHaveText("field");
  await away(page);
  await expect(page.locator(".mc-preview")).toHaveCount(0);
  await node(page, "v:sizes:?tiny").locator("svg[data-waiting]").hover();
  await expect(page.locator(".mc-preview")).toContainText("Waiting for a value");
});

test("a printed field's entry previews the fields that read it, counted", async ({ page }) => {
  await open(page);
  await entryOf(page, "label_printed").hover();
  await expect(page.locator(".mc-preview")).toHaveText(/label printed.*printed wording.*Read by.*2 fields: label, label alt/);
});

test("a click selects: the box is marked, its path keeps its look, the rest dims, and nothing moves", async ({ page }) => {
  await open(page);
  const before = await places(page);

  await node(page, "f:label_alt").click();
  await away(page);
  expect(await states(page)).toEqual({
    "w:grade 3": "path", "w:old alpha": "dim", "w:grade 4": "dim", "w:tiny": "dim",
    "f:label": "dim", "f:label_alt": "selected", "f:size": "dim",
    "v:labels:a": "dim", "v:labels:b": "path", "v:sizes:?tiny": "dim",
  });
  await expect(node(page, "f:label_alt")).toHaveAttribute("aria-pressed", "true");
  await expect(entryOf(page, "label_alt")).toHaveAttribute("aria-pressed", "true");
  const lines = await graph(page).locator("[data-link]").evaluateAll((els) => Object.fromEntries(els.map((el) => [el.getAttribute("data-link"), el.getAttribute("data-state")])));
  expect(lines).toMatchObject({ "w:grade 3>f:label_alt": "path", "f:label_alt>v:labels:b": "path", "w:grade 3>f:label": "dim", "f:label>v:labels:a": "dim" });
  // A path keeps the normal look, and the rest steps back.
  const opacity = (key: string) => graph(page).locator(`[data-link="${key}"]`).evaluate((el) => getComputedStyle(el).opacity);
  expect(await opacity("w:grade 3>f:label_alt")).toBe("1");
  expect(Number(await opacity("w:grade 3>f:label"))).toBeLessThan(0.5);
  expect(await places(page)).toEqual(before);
  expect((await axe(page).analyze()).violations).toEqual([]);

  // The same item clicked again lets go.
  await node(page, "f:label_alt").click();
  await away(page);
  expect(Object.values(await states(page)).every((state) => state === "normal")).toBe(true);
});

test("a click on a field in the list does what a click on it in the graph does, and the graph holds still", async ({ page }) => {
  await open(page);
  const before = await places(page);

  await node(page, "f:label").click();
  await away(page);
  const fromGraph = await states(page);
  await node(page, "f:label").click();
  await away(page);

  await entryOf(page, "label").click();
  await away(page);
  expect(await states(page)).toEqual(fromGraph);
  expect(fromGraph["f:label"]).toBe("selected");
  await expect(node(page, "f:label")).toHaveAttribute("aria-pressed", "true");
  expect(await places(page)).toEqual(before);

  // A graph box marks its line in the list.
  await node(page, "f:label_alt").click();
  await expect(entryOf(page, "label_alt")).toHaveAttribute("aria-pressed", "true");
  await expect(entryOf(page, "label")).toHaveAttribute("aria-pressed", "false");

  // A printed field in the list selects the wordings read from it.
  await entryOf(page, "label_printed").click();
  await away(page);
  const printed = await states(page);
  expect([printed["w:grade 3"], printed["w:old alpha"], printed["w:grade 4"]]).toEqual(["selected", "selected", "selected"]);
  expect(printed["w:tiny"]).toBe("dim");
});

test("pointing traces a path in a second colour through dimmed boxes, and moving away returns to the selection", async ({ page }) => {
  await open(page);
  const before = await places(page);
  await node(page, "f:label_alt").click();
  await away(page);
  expect(await pointedKeys(page)).toEqual([]);

  // "grade 4" lies off the selection's path: its own path lights up all the same, and no further than what was read from it.
  await node(page, "w:grade 4").hover();
  expect(await pointedKeys(page)).toEqual(["f:label", "w:grade 4"]);
  await expect(node(page, "f:label")).toHaveAttribute("data-state", "dim");
  await expect(node(page, "f:label_alt")).toHaveAttribute("data-state", "selected");
  const traced = graph(page).locator("[data-pointed-link]");
  await expect(traced).toHaveCount(1);
  const stroke = (locator: ReturnType<typeof traced.first>) => locator.evaluate((el) => getComputedStyle(el).stroke);
  const normal = await stroke(graph(page).locator('[data-link="w:grade 3>f:label_alt"]'));
  expect(await stroke(traced.first())).not.toBe(normal);
  // The pointed colour is not the selection's mark.
  const border = (key: string) => box(page, key).evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(await border("w:grade 4")).not.toBe(await border("f:label_alt"));
  expect(await places(page)).toEqual(before);

  // Moving away returns to the selection alone.
  await away(page);
  expect(await pointedKeys(page)).toEqual([]);
  await expect(traced).toHaveCount(0);
  expect((await states(page))["f:label_alt"]).toBe("selected");

  // Pointing at the selected item adds nothing.
  await node(page, "f:label_alt").hover();
  expect(await pointedKeys(page)).toEqual([]);
  await expect(traced).toHaveCount(0);

  // A field in the list traces its path in the graph; keyboard focus does the same as the pointer.
  await entryOf(page, "label").hover();
  expect(await pointedKeys(page)).toEqual(["f:label", "v:labels:a", "w:grade 3", "w:grade 4", "w:old alpha"]);
  await away(page);
  await node(page, "v:sizes:?tiny").focus();
  expect(await pointedKeys(page)).toEqual(["f:size", "v:sizes:?tiny", "w:tiny"]);
  await node(page, "v:sizes:?tiny").blur();
  expect(await pointedKeys(page)).toEqual([]);
  // Tab walks on from one box to the next, through the gap's one stop between columns, tracing each box as it arrives.
  await node(page, "w:tiny").focus();
  await page.keyboard.press("Tab");
  await expect(graph(page).getByRole("group", { name: "Lines from each wording to the field that read it" }).getByRole("img").first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(node(page, "f:label")).toBeFocused();
  expect(await pointedKeys(page)).toEqual(["f:label", "v:labels:a", "w:grade 3", "w:grade 4", "w:old alpha"]);
  await page.keyboard.press("Tab");
  await expect(node(page, "f:label_alt")).toBeFocused();
  // It is part of the selection, so it adds nothing.
  expect(await pointedKeys(page)).toEqual([]);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("hundreds of wordings show their top entries with +n more, and a search keeps its survivors behind it", async ({ page }) => {
  await open(page, many);
  const wordings = graph(page).locator('[data-column="wording"]');
  const heading = (kind: string) => graph(page).locator(`[data-head="${kind}"] h3`);
  await expect(heading("wording")).toHaveText("Printed wording · 300 wordings");
  await expect(wordings.locator("[data-node]")).toHaveCount(12);
  await expect(wordings.locator("[data-more]")).toHaveText("+288 more wordings");
  // Every column holds a search, whatever it holds.
  for (const unit of ["wordings", "fields", "values"]) await expect(graph(page).getByLabel(`Search ${unit}`)).toBeVisible();
  await expect(graph(page).locator('[data-column="value"] [data-more]')).toHaveCount(0);

  await graph(page).getByLabel("Search wordings").fill("wording 29");
  // "wording 29" and "wording 290" to "wording 299".
  await expect(wordings.locator("[data-node]")).toHaveCount(11);
  await expect(wordings.locator("[data-more]")).toHaveCount(0);
  await expect(heading("wording")).toHaveText("Printed wording · 11 of 300 wordings");
  await expect(graph(page).locator("[data-link]")).toHaveCount(11 + 1);
  expect((await axe(page).analyze()).violations).toEqual([]);

  // What survives past the twelfth waits behind "+n more", and opens whole.
  await graph(page).getByLabel("Search wordings").fill("wording 1");
  await expect(heading("wording")).toHaveText("Printed wording · 111 of 300 wordings");
  await expect(wordings.locator("[data-more]")).toHaveText("+99 more wordings");
  await wordings.locator("[data-more]").click();
  await expect(wordings.locator("[data-box]")).toHaveCount(111);
});

test("every head holds its search and order on one line, below its title, level with the others', and the bodies start level, with 4 wordings and with 300", async ({ page }) => {
  for (const served of [results, many]) {
    await open(page, served);
    const heads = await graph(page).evaluate((root) => {
      const middle = (el: Element) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2);
      const middles = (selector: string) => [...root.querySelectorAll(selector)].map(middle);
      const titles = [...root.querySelectorAll("[data-head] h3")].map((el) => Math.round(el.getBoundingClientRect().bottom));
      const lines = [...root.querySelectorAll("[data-head]")].map((head) => {
        const search = head.querySelector("input")!.getBoundingClientRect();
        const order = head.querySelector("button:not([data-head-name])")!.getBoundingClientRect();
        return { apart: Math.abs(search.top + search.height / 2 - (order.top + order.height / 2)), after: order.left - search.right, top: Math.min(search.top, order.top) };
      });
      return { searches: middles("[data-head] input"), orders: middles("[data-head] button:not([data-head-name])"), bodies: [...root.querySelectorAll("[data-column]")].map((el) => Math.round(el.getBoundingClientRect().top)), titles, lines };
    });
    for (const level of [heads.searches, heads.orders, heads.bodies]) expect(new Set(level).size).toBe(1);
    expect(heads.lines).toHaveLength(3);
    heads.lines.forEach((line, i) => {
      // One line: the order beside the search, centred on it, under the title.
      expect(line.apart).toBeLessThan(2);
      expect(line.after).toBeGreaterThanOrEqual(0);
      expect(line.top).toBeGreaterThanOrEqual(heads.titles[i]!);
    });
  }
});

test("each gap's \"read from\" is a connector below the titles, between the columns, never on a title's line", async ({ page }) => {
  await open(page);
  const placed = await graph(page).evaluate((root) => {
    const rect = (el: Element) => el.getBoundingClientRect();
    const heads = [...root.querySelectorAll("[data-head]")].map(rect);
    const titles = [...root.querySelectorAll("[data-head] h3")].map(rect);
    return [...root.querySelectorAll("[data-caption]")].map((el, i) => {
      const caption = rect(el);
      const words = rect(el.firstElementChild!);
      return { betweenLeft: caption.left - heads[i]!.right, betweenRight: heads[i + 1]!.left - caption.right, belowTitles: words.top - Math.max(...titles.map((t) => t.bottom)), arrow: !!el.querySelector("svg path") };
    });
  });
  expect(placed).toHaveLength(2);
  for (const caption of placed) {
    expect(caption.betweenLeft).toBeGreaterThanOrEqual(0);
    expect(caption.betweenRight).toBeGreaterThanOrEqual(0);
    expect(caption.belowTitles).toBeGreaterThanOrEqual(0);
    expect(caption.arrow).toBe(true);
  }
  for (const title of await graph(page).locator("h3").allInnerTexts()) expect(title).not.toContain("read from");
});

test("a search keeps the other columns to what connects to a match, and two searches to what connects to both", async ({ page }) => {
  await open(page);
  const heading = (kind: string) => graph(page).locator(`[data-head="${kind}"] h3`);
  await graph(page).getByLabel("Search wordings").fill("grade 3");
  await expect(heading("wording")).toHaveText("Printed wording · 1 of 4 wordings");
  await expect(heading("field")).toHaveText("Schema field · 2 of 5 fields");
  await expect(heading("value")).toHaveText("Value read · 2 of 3 values");
  expect(Object.keys(await states(page)).sort()).toEqual(["f:label", "f:label_alt", "v:labels:a", "v:labels:b", "w:grade 3"]);
  const links = () => graph(page).locator("[data-link]").evaluateAll((els) => els.map((el) => el.getAttribute("data-link")).sort());
  expect(await links()).toEqual(["f:label>v:labels:a", "f:label_alt>v:labels:b", "w:grade 3>f:label", "w:grade 3>f:label_alt"]);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await graph(page).getByLabel("Search values").fill("Alpha");
  expect(Object.keys(await states(page)).sort()).toEqual(["f:label", "v:labels:a", "w:grade 3"]);
  expect(await links()).toEqual(["f:label>v:labels:a", "w:grade 3>f:label"]);
});

test("each column orders by rows, fewest first, and Printed and Value follow the Field column in Field order", async ({ page }) => {
  await open(page);
  const order = (kind: string) => graph(page).locator(`[data-column="${kind}"] [data-node]`).evaluateAll((els) => els.map((el) => el.getAttribute("data-node")));
  const menu = (kind: string) => graph(page).locator(`[data-head="${kind}"]`).getByRole("button", { name: /^Order/ });
  await expect(menu("field")).toHaveText(/Most rows/);
  expect(await order("field")).toEqual(["f:label", "f:label_alt", "f:size"]);

  await menu("field").click();
  await expect(page.getByRole("menuitemradio", { name: "Field order" })).toHaveCount(0);
  await expect(page.getByRole("menuitemradio")).toHaveCount(2);
  await expect(page.getByRole("menuitemradio", { checked: true })).toHaveText(/Most rows/);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await page.getByRole("menuitemradio", { name: "Fewest rows" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(menu("field")).toHaveText(/Fewest rows/);
  expect(await order("field")).toEqual(["f:label_alt", "f:size", "f:label"]);

  await menu("wording").click();
  await page.getByRole("menuitemradio", { name: "Field order" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(menu("wording")).toHaveText(/Field order/);
  expect(await order("wording")).toEqual(["w:grade 3", "w:tiny", "w:grade 4", "w:old alpha"]);

  await menu("wording").click();
  await page.getByRole("menuitemradio", { name: "Field order", checked: true }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(menu("wording")).toHaveText(/Field order/);
  expect(await order("wording")).toEqual(["w:grade 3", "w:tiny", "w:grade 4", "w:old alpha"]);
});

const preview = (page: Page) => page.locator(".mc-preview");
const ALPHA = /Alpha.*Covers.*Every alpha grade\..*Does not cover.*Beta grades\./;

test("hovering a value whose entry has a scope and excludes previews them, each named, and Escape closes it", async ({ page }) => {
  await open(page);
  await node(page, "v:labels:a").hover();
  await expect(preview(page)).toHaveText(ALPHA);
  await expect(node(page, "v:labels:a")).toHaveAccessibleDescription(/Every alpha grade\..*Beta grades\./);
  await settled(page);
  expect((await axe(page).disableRules(["aria-dialog-name"]).analyze()).violations).toEqual([]);

  await node(page, "v:labels:a").focus();
  await page.keyboard.press("Escape");
  await expect(preview(page)).toHaveCount(0);
  await expect(node(page, "v:labels:a")).toBeFocused();
  await expect(page.getByTestId("table-drawer")).toBeVisible();
});

test("focus previews a value too, and Enter and a click still select it", async ({ page }) => {
  await open(page);
  await node(page, "v:labels:b").focus();
  await page.keyboard.press("Shift+Tab");
  await expect(node(page, "v:labels:a")).toBeFocused();
  await expect(preview(page)).toHaveText(ALPHA);
  await page.keyboard.press("Enter");
  await expect(node(page, "v:labels:a")).toHaveAttribute("data-state", "selected");
  await page.keyboard.press("Enter");
  await expect(node(page, "v:labels:a")).toHaveAttribute("data-state", "normal");
  await node(page, "v:labels:a").click();
  await expect(node(page, "v:labels:a")).toHaveAttribute("data-state", "selected");
});

test("a value whose entry has neither scope nor excludes previews its name, kind and rows alone", async ({ page }) => {
  await open(page);
  await node(page, "v:labels:b").hover();
  await expect(preview(page)).toHaveText(/^BetaKindvalueRows1 row$/);
  await expect(node(page, "v:labels:b")).not.toHaveAttribute("title");
});

test("a value waiting for an entry says so in its preview", async ({ page }) => {
  await open(page);
  await node(page, "v:sizes:?tiny").hover();
  await expect(preview(page)).toContainText("tiny");
  await expect(preview(page)).toContainText("Waiting for a value");
});

test("each head's icon and name are one button previewing what its column holds, on hover and on focus", async ({ page }) => {
  await open(page);
  const nameOf = (kind: string) => graph(page).locator(`[data-head-name="${kind}"]`);
  const heads = [
    ["wording", "Printed wording", "The words each paper printed"],
    ["field", "Schema field", "The fields that read those words"],
    ["value", "Value read", "What each field read the words as"],
  ] as const;
  for (const [kind, name, about] of heads) {
    await expect(nameOf(kind)).toHaveAccessibleName(name);
    await nameOf(kind).hover();
    await expect(preview(page)).toContainText(about);
    await away(page);
    await expect(preview(page)).toHaveCount(0);
  }
  // Keyboard focus last: React Aria opens no preview on hover until the pointer presses again.
  for (const [kind, , about] of heads) {
    await nameOf(kind).focus();
    await expect(preview(page)).toContainText(about);
    await expect(nameOf(kind)).toHaveAccessibleDescription(new RegExp(about));
    if (kind === "value") {
      await settled(page);
      expect((await axe(page).disableRules(["aria-dialog-name"]).analyze()).violations).toEqual([]);
    }
    await nameOf(kind).blur();
    await expect(preview(page)).toHaveCount(0);
  }
});

test("the page reads the run's vocabularies once, shared by every drawer", async ({ page }) => {
  let reads = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/run/r1/vocabulary")) reads += 1;
  });
  await open(page);
  await expect(node(page, "v:labels:a")).toHaveText(/^Alpha/);
  await page.locator('button[data-table="site"]').click();
  await expect(page.getByTestId("table-drawer")).toHaveAccessibleName("site fields");
  await page.locator('button[data-table="sample"]').click();
  await expect(node(page, "v:labels:a")).toHaveText(/^Alpha/);
  expect(reads).toBe(1);
});

test("a selected box says its path in words, and each line says what it joins on hover and on focus", async ({ page }) => {
  await open(page);
  const status = page.getByTestId("table-drawer").getByRole("status");
  await expect(status).toHaveText("Select a box to read its path in words.");

  // Selecting a field box says every reading of its path, from the accessible tree.
  await node(page, "f:label_alt").click();
  await away(page);
  await expect(status).toHaveText("Path · 2 readings: label alt read “grade 3” in 1 row; label alt became Beta in 1 row");

  // Enter selects a focused box, and the status says its path; a point leaves it be.
  await node(page, "w:grade 4").focus();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Path · 1 reading: label read “grade 4” in 1 row");
  await node(page, "f:label").hover();
  await expect(status).toHaveText("Path · 1 reading: label read “grade 4” in 1 row");
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Select a box to read its path in words.");

  // Hover shows a line's words, and the line takes the pointed colour.
  await away(page);
  // The pointer rests on the line's own middle: a box around a curve holds other lines.
  const middle = await graph(page).locator('[data-line-target="w:grade 3>f:label"]').evaluate((el: SVGPathElement) => {
    const at = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()!);
    return { x: at.x, y: at.y };
  });
  await page.mouse.move(middle.x, middle.y);
  await expect(page.locator(".mc-tooltip")).toHaveText("label read “grade 3” in 1 row");
  await expect(graph(page).locator('[data-pointed-link="w:grade 3>f:label"]')).toHaveCount(1);

  // Each gap is one tab stop, a group of lines the arrow keys walk, each named by its words.
  const gap = graph(page).getByRole("group", { name: "Lines from each wording to the field that read it" });
  const lines = gap.getByRole("img");
  await expect(gap.locator('[tabindex="0"]')).toHaveCount(1);
  await lines.first().focus();
  await expect(page.locator(".mc-tooltip")).toHaveText((await lines.first().getAttribute("aria-label"))!);
  await page.keyboard.press("ArrowDown");
  await expect(lines.nth(1)).toBeFocused();
  await expect(lines.nth(1)).toHaveAccessibleName(/ read “/);
  await page.keyboard.press("ArrowUp");
  await expect(lines.first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(lines.last()).toBeFocused();
  await expect(gap.locator('[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press("Home");
  await expect(lines.first()).toBeFocused();
  // No line or gap carries a title.
  expect(await graph(page).locator("title, [title]").evaluateAll((els) => els.filter((el) => el.closest("svg")).length)).toBe(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

// A cohort-like table: a reader, a stated number and a stated text copied as printed, and a field a rule fills from the reader's entry.
const copiedFields = [field("n_total", { type: "number" }), field("design"), field("family", { mode: "read", computed: { fromField: "label", via: "family" } })];
const mixed = { ...run, frames: [{ ...run.frames[0], entities: [{ ...sample, fields: [...sample.fields, ...copiedFields] }, site] }] };
const mixedResults = [
  result("res1", "p1", row("r1", cell("sample_id", text("S1")), cell("label_printed", text("grade 3")), cell("label", term("labels", "a", "grade 3")), cell("n_total", text("40")), cell("design", text("cohort")))),
  result("res2", "p2", row("r2", cell("sample_id", text("S2")), cell("n_total", text("12")), cell("family", text("A")))),
];
// A table every field of which is copied as printed.
const cohort = { name: "sample", parent: "", key: ["sample_id"], fields: [field("sample_id"), field("n_total", { type: "number" }), field("design")] };
const onlyStated = { ...run, frames: [{ ...run.frames[0], entities: [cohort, site] }] };
const stated = [result("res1", "p1", row("r1", cell("sample_id", text("S1")), cell("n_total", text("40")), cell("design", text("cohort"))))];

/** Each band's line, field box, marks and the graph's columns, in the page. */
const bands = (page: Page) =>
  graph(page).evaluate((root) => {
    const rect = (el: Element | null) => (el ? el.getBoundingClientRect().toJSON() as DOMRect : null);
    const column = (kind: string) => rect(root.querySelector(`[data-column="${kind}"]`))!;
    const lowest = Math.max(...["wording", "field", "value"].map((kind) => column(kind).bottom));
    return [...root.querySelectorAll("[data-band]")].map((band) => ({
      key: band.getAttribute("data-band"),
      mode: band.getAttribute("data-band-mode"),
      line: rect(band.querySelector("[data-band-line]"))!,
      box: rect(band.querySelector("[data-box]"))!,
      copied: rect(band.querySelector("[data-copied]")),
      rule: rect(band.querySelector("[data-rule]")),
      nodes: band.querySelectorAll("[data-node]").length,
      wording: column("wording"),
      field: column("field"),
      value: column("value"),
      lowest,
    }));
  });

test("a copied field is one straight band from Printed through its field's box across Value, marked =, with no Printed or Value box, below the read fields", async ({ page }) => {
  await open(page, mixedResults, mixed);
  const drawn = await bands(page);
  expect(drawn.map((band) => [band.key, band.mode])).toEqual([["f:sample_id", "stated"], ["f:n_total", "stated"], ["f:design", "stated"], ["f:family", "computed"]]);
  for (const band of drawn.filter((one) => one.mode === "stated")) {
    expect(band.line.height).toBeLessThanOrEqual(2);
    expect(Math.abs(band.line.left - band.wording.left)).toBeLessThan(1);
    expect(Math.abs(band.line.right - band.value.right)).toBeLessThan(1);
    // Its one box is its field's, in the Field column, on the line.
    expect(band.nodes).toBe(1);
    expect(band.box.left).toBeGreaterThanOrEqual(band.field.left - 1);
    expect(band.box.right).toBeLessThanOrEqual(band.field.right + 1);
    expect(Math.abs(band.box.top + band.box.height / 2 - (band.line.top + band.line.height / 2))).toBeLessThan(1.5);
    // "=" sits between Field and Value, on the line.
    expect(band.copied!.left).toBeGreaterThanOrEqual(band.field.right);
    expect(band.copied!.right).toBeLessThanOrEqual(band.value.left);
    expect(band.rule).toBeNull();
    expect(band.box.top).toBeGreaterThanOrEqual(band.lowest);
  }
  await expect(graph(page).locator('[data-band="f:n_total"] [data-copied]')).toHaveAccessibleName(/Copied as printed/);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("edges follow their field's mode: curved for a read field, straight for a copied one, and from its rule for a computed one", async ({ page }) => {
  await open(page, mixedResults, mixed);
  const curves = await graph(page).locator("[data-link]").evaluateAll((els) => els.map((el) => el.getAttribute("d")!));
  expect(curves.length).toBeGreaterThan(0);
  for (const d of curves) expect(d).toMatch(/ C/);
  const computed = (await bands(page)).find((band) => band.mode === "computed")!;
  // The line starts where the rule ends, at Printed's inner edge, and runs straight across Value.
  expect(computed.rule).not.toBeNull();
  expect(computed.copied).toBeNull();
  expect(Math.abs(computed.line.left - computed.wording.right)).toBeLessThan(1);
  expect(Math.abs(computed.rule!.right - computed.line.left)).toBeLessThan(1);
  expect(computed.line.height).toBeLessThanOrEqual(2);
  expect(Math.abs(computed.line.right - computed.value.right)).toBeLessThan(1);
  await expect(graph(page).locator('[data-band="f:family"] [data-rule]')).toHaveAccessibleName("Made by a rule: family of label");
});

test("a band selects like a box, from the graph or the list, and says how its value came to be", async ({ page }) => {
  await open(page, mixedResults, mixed);
  const status = page.getByTestId("table-drawer").getByRole("status");
  await node(page, "f:n_total").click();
  await away(page);
  await expect(node(page, "f:n_total")).toHaveAttribute("data-state", "selected");
  await expect(node(page, "f:label")).toHaveAttribute("data-state", "dim");
  await expect(status).toHaveText("Path · n total copied as printed in 2 rows");
  await entryOf(page, "design").click();
  await expect(node(page, "f:design")).toHaveAttribute("data-state", "selected");
  await expect(status).toHaveText("Path · design copied as printed in 1 row");
});

test("a table of only copied fields shows its bands, not the empty message", async ({ page }) => {
  await open(page, stated, onlyStated);
  await expect(page.getByTestId("mapping-graph-empty")).toHaveCount(0);
  expect((await bands(page)).map((band) => [band.key, band.mode])).toEqual([["f:sample_id", "stated"], ["f:n_total", "stated"], ["f:design", "stated"]]);
  await expect(graph(page).locator("[data-link]")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a search that hides every band says nothing matches, and one that keeps a band does not", async ({ page }) => {
  await open(page, stated, onlyStated);
  await graph(page).getByLabel("Search wordings").fill("zzz");
  await expect(graph(page).getByTestId("mapping-graph-nomatch")).toBeVisible();
  await expect(graph(page).locator("[data-band]")).toHaveCount(0);
  await graph(page).getByLabel("Search wordings").fill("");
  await graph(page).getByLabel("Search fields").fill("n tot");
  await expect(graph(page).getByTestId("mapping-graph-nomatch")).toHaveCount(0);
  await expect(graph(page).locator("[data-band]")).toHaveCount(1);
});
