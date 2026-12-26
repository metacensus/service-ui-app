import { apiPrefix as api } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "" });
const entity = (name: string, parent = "") => ({ name, parent, key: [`${name}_id`], fields: [field(`${name}_id`)] });

// Three levels with uneven branches: region holds site (three children) and depot; crate holds label, which holds hinge.
const small = [
  entity("region"), entity("site", "region"), entity("plot", "site"), entity("bed", "site"), entity("row", "site"), entity("depot", "region"),
  entity("crate"), entity("label", "crate"), entity("hinge", "label"),
];
// 29 tables: a root, four children, six under each.
const wide = [
  entity("farm"),
  ...["north", "south", "east", "west"].flatMap((side) => [entity(side, "farm"), ...Array.from({ length: 6 }, (_, i) => entity(`${side}_${i}`, side))]),
];

const serve = async (page: Page, entities: ReturnType<typeof entity>[]) => {
  const run = {
    id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
    papers: [{ paperId: "p1", publicationFileId: "f1", inputSha256: "" }],
    frames: [{ version: "s001", sha256: "sha256:5c1d0e8a42", entities }],
  };
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.locator("button[data-table]").first()).toBeVisible();
};

const tables = (page: Page) => page.locator("button[data-table]");
const box = async (page: Page, name: string) => (await page.locator(`[data-card="${name}"]`).boundingBox())!;
const middle = ({ y, height }: { y: number; height: number }) => y + height / 2;
const canvas = (page: Page) => page.getByTestId("schema-canvas");

/** The first root's subtree, which every toggle under crate holds still. */
const region = ["region", "site", "plot", "bed", "row", "depot"];

type Frame = { cards: Record<string, { left: number; top: number }>; ends: Record<string, { x: number; y: number }> };
/** Clicks a table's tab and records, every frame for half a second, each card's place and each line's end, in the canvas's coordinates. */
const sampleToggle = (page: Page, name: string) =>
  page.evaluate(async (name) => {
    const frames: Frame[] = [];
    const sample = () => {
      const cards = Object.fromEntries([...document.querySelectorAll<HTMLElement>("[data-card]")].map((el) => [el.dataset.card!, { left: el.offsetLeft, top: el.offsetTop }]));
      const ends = Object.fromEntries(
        [...document.querySelectorAll<SVGPathElement>("path[data-line]")].map((path) => {
          const { x, y } = path.getPointAtLength(path.getTotalLength());
          return [path.dataset.line!, { x, y }];
        })
      );
      frames.push({ cards, ends });
    };
    sample();
    document.querySelector<HTMLElement>(`button[data-tab="${name}"]`)!.click();
    const start = performance.now();
    while (performance.now() - start < 500) {
      await new Promise(requestAnimationFrame);
      sample();
    }
    return frames;
  }, name);

test("a tree of fewer than 25 tables lands with every table shown, each opened parent centred on its children", async ({ page }) => {
  await serve(page, small);
  await expect(tables(page)).toHaveCount(small.length);
  for (const [parent, first, last] of [["region", "site", "depot"], ["site", "plot", "row"], ["crate", "label", "label"]]) {
    await expect(page.locator(`button[data-tab="${parent}"]`)).toHaveAttribute("aria-expanded", "true");
    expect(middle(await box(page, parent))).toBeCloseTo((middle(await box(page, first)) + middle(await box(page, last))) / 2, 0);
  }
  // No level is pinned to the top: region sits below plot, the topmost card.
  expect((await box(page, "region")).y).toBeGreaterThan((await box(page, "plot")).y);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a tree of 29 tables lands with its root open and the level that would pass 25 folded", async ({ page }) => {
  await serve(page, wide);
  await expect(tables(page)).toHaveText(["Farm", "North", "South", "East", "West"]);
  await expect(page.locator('button[data-tab="farm"]')).toHaveAttribute("aria-expanded", "true");
  for (const side of ["north", "south", "east", "west"]) await expect(page.locator(`button[data-tab="${side}"]`)).toHaveAttribute("aria-expanded", "false");
});

test("a toggle holds every card of the root subtrees before the one holding it, and moves that subtree as one where its contour changes, every line ending on its child's left edge", async ({ page }) => {
  await serve(page, small);
  const frames = await sampleToggle(page, "crate");
  const [first, last] = [frames[0]!, frames.at(-1)!];
  // The label and hinge go at once; every card before crate holds still in every frame.
  expect(Object.keys(last.cards)).not.toContain("label");
  for (const name of region) for (const frame of frames) expect(frame.cards[name]).toEqual(first.cards[name]);
  // Crate rises, passing through places between where it starts and where it ends.
  const tops = frames.map((frame) => frame.cards.crate!.top);
  expect(last.cards.crate!.top).toBeLessThan(first.cards.crate!.top);
  expect(tops.some((top) => top < first.cards.crate!.top && top > last.cards.crate!.top)).toBe(true);
  for (const frame of frames)
    for (const [child, end] of Object.entries(frame.ends)) {
      const card = frame.cards[child]!;
      expect(end.x).toBeCloseTo(card.left, 0);
      expect(end.y).toBeCloseTo(card.top + 32, 0);
    }

  // Opening it again brings the label, and the hinge under it, in from crate's level, beside it all the way.
  for (const frame of await sampleToggle(page, "crate"))
    for (const name of ["label", "hinge"]) if (frame.cards[name]) expect(frame.cards[name].top).toBeCloseTo(frame.cards.crate!.top, 0);

  // Folding a table inside the later root's subtree holds every card of region's.
  for (const frame of await sampleToggle(page, "label")) for (const name of region) expect(frame.cards[name]).toEqual(first.cards[name]);
});

test("under reduced motion, a moving card takes only its two places", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await serve(page, small);
  const tops = new Set((await sampleToggle(page, "crate")).map((frame) => frame.cards.crate!.top));
  expect(tops.size).toBe(2);
});

test("in a small viewport the canvas scrolls both ways, and a selected card's outline is whole at either end", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await serve(page, small);
  const scrolls = await canvas(page).evaluate((el) => ({ x: el.scrollWidth > el.clientWidth, y: el.scrollHeight > el.clientHeight }));
  expect(scrolls).toEqual({ x: true, y: true });

  /** Whether a card's outline, its stroke included, lies inside the canvas's visible box. */
  const inside = (outline: Locator) =>
    outline.evaluate((path) => {
      const view = path.closest<HTMLElement>("[data-testid=schema-canvas]")!;
      const { left, top } = view.getBoundingClientRect();
      const drawn = path.getBoundingClientRect();
      const half = parseFloat(getComputedStyle(path).strokeWidth) / 2;
      return drawn.left - half >= left && drawn.right + half <= left + view.clientWidth && drawn.top - half >= top && drawn.bottom + half <= top + view.clientHeight;
    });
  for (const name of ["plot", "crate"]) {
    await page.locator(`button[data-table="${name}"]`).click();
    const outline = page.locator(`[data-card="${name}"] [data-outline]`);
    await expect(outline).toHaveCSS("stroke-width", "3px");
    expect(await inside(outline)).toBe(true);
  }
});

test("scrolled to the bottom, the last card clears the legend", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await serve(page, small);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await canvas(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const legend = (await page.getByTestId("schema-legend").boundingBox())!;
  const crate = await box(page, "crate");
  expect(crate.y + crate.height).toBeLessThanOrEqual(legend.y);
});

test("card and tab share one outline, stroked alike by the pointer over either and when selected", async ({ page }) => {
  await serve(page, small);
  const outline = page.locator('[data-card="site"] [data-outline]');
  const stroke = () => outline.evaluate((el) => `${getComputedStyle(el).stroke} ${getComputedStyle(el).strokeWidth}`);
  const opened = await stroke();
  await page.locator('button[data-table="site"]').hover();
  const overCard = await stroke();
  await page.locator('button[data-tab="site"]').hover();
  const overTab = await stroke();
  expect(overCard).not.toBe(opened);
  expect(overTab).toBe(overCard);
  await expect(page.locator(".mc-tooltip")).toHaveText("Hide the 3 child tables of Site");

  await page.locator('button[data-table="site"]').click();
  const selected = await stroke();
  expect(selected).not.toBe(overCard);
  await page.locator('button[data-tab="site"]').hover();
  expect(await stroke()).toBe(selected);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
