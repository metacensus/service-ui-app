import { apiPrefix as api } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { expect, json, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1280, height: 1000 } });

// The Schema page explains itself in two kinds of overlay, a Tooltip and a Preview. Both open after library-ui's one hover delay, 400 ms,
// so each spec below runs a fake clock, rests the pointer on a surface, and reads the overlay one millisecond before the delay and one after.
// A component that sets a delay of its own opens early or late and fails.

const HOVER_DELAY = 400;

const field = (name: string, rest: Record<string, unknown> = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", ...rest });
const study = { name: "study", parent: "", key: ["study_id"], fields: [field("study_id"), field("place")] };
const arm = { name: "arm", parent: "study", key: ["arm_id"], fields: [field("arm_id"), field("note")] };
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: [{ paperId: "p1", publicationFileId: "f1", inputSha256: "" }],
  frames: [{ version: "s001", sha256: "sha256:11fa67f990", entities: [study, arm] }],
};
const text = (t: string) => ({ kind: "Text", text: t, number: "", flag: false, missing: "" });
const cell = (name: string, value: unknown) => ({ field: name, values: [value], evidenceKeys: [], derivations: [] });
const result = {
  id: "res1", paperId: "p1", topicId: "t1", runId: "r1", schemaVersion: "s001", evidence: [],
  rows: [
    { entity: "study", key: "s1", parentKey: "", cells: [cell("study_id", text("S1")), cell("place", text("north"))] },
    { entity: "arm", key: "a1", parentKey: "s1", cells: [cell("arm_id", text("A1")), cell("note", text("free words"))] },
  ],
};

const serveSchema = async (page: Page) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: [{ id: result.id, paperId: result.paperId, schemaVersion: result.schemaVersion, rows: result.rows.length }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ id: "p1", topicId: "t1", publicationId: "pub-p1", authorId: "u1", publication: { id: "pub-p1", title: "Paper p1", published: { year: "2021", month: "", day: "" }, authors: [{ family: "Okafor", given: "A", literal: "", orcid: "" }] } }] })),
  );
};

/** Holds the page's timers, so only `runFor` moves them. */
const freeze = async (page: Page) => {
  await page.clock.install();
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.locator("button[data-table]")).toHaveText(["study", "arm"]);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1000);
};

/** The pointer rests on the page's heading, and every overlay has closed and the cooldown after it has run out. */
const rest = async (page: Page) => {
  const box = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.move(box.x + 8, box.y + box.height / 2, { steps: 3 });
  await page.clock.runFor(2000);
  await expect(page.locator(".mc-tooltip, .mc-preview")).toHaveCount(0);
};

/** The pointer moves to where `target` is drawn, an SVG path at its midpoint along its length. */
const point = async (page: Page, target: Locator) => {
  await target.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
  const at = await target.evaluate((el) => {
    if (el instanceof SVGGeometryElement) {
      const on = el.getPointAtLength(el.getTotalLength() / 2);
      const { x, y } = new DOMPoint(on.x, on.y).matrixTransform(el.getScreenCTM()!);
      return { x, y };
    }
    const box = el.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.mouse.move(at.x, at.y, { steps: 4 });
};

/** `target`'s overlay is absent for the whole of the shared delay, and present once it has run. */
const opensAfterTheSharedDelay = async (page: Page, target: Locator, overlay: string) => {
  await rest(page);
  await point(page, target);
  await page.clock.runFor(HOVER_DELAY - 1);
  await expect(page.locator(overlay)).toHaveCount(0);
  await page.clock.runFor(2);
  await expect(page.locator(overlay)).toBeVisible();
  await rest(page);
};

test.describe("a Schema explanation opens after library-ui's hover delay", () => {
  test.beforeEach(async ({ page }) => {
    await serveSchema(page);
    await freeze(page);
  });

  test("a Tooltip: a table's tab, a line between tables, and the drawer's handle", async ({ page }) => {
    await opensAfterTheSharedDelay(page, page.locator('button[data-tab="study"]'), ".mc-tooltip");
    await opensAfterTheSharedDelay(page, page.locator('[data-line-target="arm"]'), ".mc-tooltip");
    await page.locator('button[data-table="arm"]').click();
    await opensAfterTheSharedDelay(page, page.getByTestId("drawer-handle"), ".mc-tooltip");
  });

  test("a Preview: a table card's strip", async ({ page }) => {
    await opensAfterTheSharedDelay(page, page.locator("[data-strip]").first(), ".mc-preview");
  });
});

// A term keeps one of the library's ten hue roles in every view, and each role draws in light and in dark.

const entry = (id: string, label: string) => ({ id, label, status: "Active", scope: "", excludes: "", aliases: [], broader: "", components: [], attributes: [] });
const TERMS = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet"];
const hueRun = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: [{ paperId: "p1", publicationFileId: "", inputSha256: "" }],
  frames: [{ version: "v1", sha256: "", entities: [{ name: "dose", parent: "", key: ["dose_id"], fields: [field("dose_id"), field("route_id", { vocabulary: "dose.route" })] }] }],
};
const vocabulary = { id: "dose.route", topicId: "t1", runId: "r1", name: "dose.route", version: "v001", sha256: "", closed: true, authority: "", entries: TERMS.map((label) => entry(label.toLowerCase(), label)), retired: [] };
const hueResult = {
  id: "res1", topicId: "t1", runId: "r1", paperId: "p1", schemaVersion: "v1", evidence: [],
  rows: TERMS.map((label, i) => ({
    entity: "dose", key: `d${i}`, parentKey: "",
    cells: [cell("dose_id", text(`dose-${i}`)), cell("route_id", { kind: "Term", term: { vocabulary: "dose.route", id: label.toLowerCase(), printed: "" } })],
  })),
};

test("each of a term's ten hue roles draws as the library's role in light and in dark", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [hueRun] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [vocabulary] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "v1", rows: hueResult.rows.length }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(hueResult)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ id: "p1", topicId: "t1", publicationId: "pub-p1", authorId: "u1", publication: { id: "pub-p1", title: "Paper p1", published: { year: "", month: "", day: "", season: "", medlineDate: "" }, authors: [] } }] })),
  );
  await page.goto("/topics/t1/topic-review/data?mode=table");
  for (const label of TERMS) await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();

  /** What the library's hue role `n` draws as under the page's scheme: its fill, its dot and its ink. */
  const role = (n: number) =>
    page.evaluate((n) => {
      const probe = document.body.appendChild(document.createElement("i"));
      probe.style.cssText = `background-color:var(--mc-hue-${n}-fill);border:1px solid var(--mc-hue-${n}-dot);color:var(--mc-hue-${n}-ink)`;
      const style = getComputedStyle(probe);
      const drawn = { fill: style.backgroundColor, dot: style.borderTopColor, ink: style.color };
      probe.remove();
      return drawn;
    }, n);
  /** What a chosen term's chip draws: its ground, its border, its text and its dot. */
  const chip = (label: string) =>
    page.getByRole("button", { name: new RegExp(`^${label}`) }).evaluate((el) => {
      const style = getComputedStyle(el);
      return { fill: style.backgroundColor, dot: style.borderTopColor, ink: style.color, marker: getComputedStyle(el.querySelector("span")!).backgroundColor };
    });

  const fills = new Map<"light" | "dark", string[]>();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const drawn: string[] = [];
    for (const [i, label] of TERMS.entries()) {
      const want = await role(i + 1);
      // A chip eases between its colours when the scheme changes.
      await expect.poll(() => chip(label), { message: `${label} draws hue ${i + 1} in ${colorScheme}` }).toEqual({ ...want, marker: want.dot });
      drawn.push(want.fill);
    }
    fills.set(colorScheme, drawn);
  }
  // Each role changes between the schemes, and no two roles draw alike in one.
  for (const [i, light] of fills.get("light")!.entries()) expect(fills.get("dark")![i], `hue ${i + 1} differs in dark`).not.toBe(light);
  for (const drawn of fills.values()) expect(new Set(drawn).size).toBe(TERMS.length);
});
