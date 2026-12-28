import { apiPrefix as api } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { KINDS } from "../src/features/reviewer-workspace/components/schema/kinds";
import { expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1280, height: 1000 } });

// Every control and mark on the Schema page explains itself on hover and on keyboard focus: the walk below brings each
// surface into view, and `audit` fails on anything that does not.

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const field = (name: string, rest: Record<string, unknown> = {}) => ({ name, type: "string", description: "", mode: "stated", required: false, vocabulary: "", printedField: "", ...rest });

// Three levels, study → arm → dose. Arm reads a printed field into a vocabulary field, holds gaps with and without a
// reason, a value still waiting for its entry, a number, and a column whose name runs past what a head shows whole.
const study = { name: "study", parent: "", key: ["study_id"], fields: [field("study_id"), field("place")] };
const arm = {
  name: "arm",
  parent: "study",
  key: ["arm_id"],
  fields: [
    field("arm_id"),
    field("shade_printed"),
    field("shade", { mode: "read", printedField: "shade_printed", vocabulary: "shades" }),
    field("note"),
    field("amount", { type: "number" }),
    field("measured_concentration_at_baseline"),
  ],
};
const dose = { name: "dose", parent: "arm", key: ["dose_id"], fields: [field("dose_id"), field("size")] };
const frame = { version: "s001", sha256: "sha256:11fa67f990", entities: [study, arm, dose] };
const run = {
  id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", userId: "u1", roles: [], pins: [], seal: {},
  papers: ["p1", "p2"].map((paperId) => ({ paperId, publicationFileId: "f1", inputSha256: "" })),
  frames: [frame],
};
// The second paper's name runs past the paper column and a group's head, so both clip.
const authors = { p1: ["Okafor", "2021"], p2: ["Lindqvist-Abernathy-Oyelaran-Castellanos", "2019"] };

const value = (kind: string, rest: Record<string, unknown> = {}) => ({ kind, text: "", number: "", flag: false, missing: "", ...rest });
const text = (t: string) => value("Text", { text: t });
const term = (id: string, printed: string) => value("Term", { term: { vocabulary: "shades", id, printed } });
const missing = (reason: string) => value("Missing", { missing: reason });
const cell = (name: string, ...values: unknown[]) => ({ field: name, values, evidenceKeys: [], derivations: [] });
const row = (entity: string, key: string, cells: unknown[], parentKey = "") => ({ entity, key, parentKey, cells });

const results = [
  {
    id: "res1",
    paperId: "p1",
    rows: [
      row("study", "s1", [cell("study_id", text("S1")), cell("place", text("north"))]),
      row("arm", "a1", [cell("arm_id", text("A1")), cell("shade_printed", text("pale one")), cell("shade", term("a", "pale one")), cell("note", missing("not_reported")), cell("amount", value("Number", { number: "12" }))], "s1"),
      row("arm", "a2", [cell("arm_id", text("A2")), cell("shade_printed", text("an unlisted shade")), cell("shade", term("", "an unlisted shade")), cell("note", missing("")), cell("measured_concentration_at_baseline", text("4.2 mg/L"))], "s1"),
      row("dose", "d1", [cell("dose_id", text("D1")), cell("size", text("small"))], "a1"),
    ],
  },
  {
    id: "res2",
    paperId: "p2",
    rows: [
      row("study", "s2", [cell("study_id", text("S2")), cell("place", text("south"))]),
      row("arm", "a3", [cell("arm_id", text("A3")), cell("shade", term("b", "deep one")), cell("note", text("free words that run on well past the width of any column the grid draws"))], "s2"),
    ],
  },
].map((result) => ({ ...result, topicId: "t1", runId: "r1", schemaVersion: "s001", evidence: [] }));
const entry = (id: string, label: string, scope = "") => ({ id, label, status: "Active", scope, excludes: "", aliases: [], broader: "", components: [], attributes: [] });
const vocabularies = [{ id: "shades", topicId: "t1", runId: "r1", name: "shades", version: "v001", sha256: "", closed: true, authority: "", entries: [entry("a", "Pale shade", "Every pale tone."), entry("b", "Deep shade")], retired: [] }];

const serve = async (page: Page) => {
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: vocabularies })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) =>
    route.fulfill(json({ items: results.map((r) => ({ id: r.id, paperId: r.paperId, schemaVersion: r.schemaVersion, rows: r.rows.length })) })),
  );
  for (const result of results) await page.route(`**${api}/topic/t1/run/r1/result/${result.id}`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(
      json({
        items: (["p1", "p2"] as const).map((id) => ({
          id,
          topicId: "t1",
          publicationId: `pub-${id}`,
          authorId: "u1",
          publication: { id: `pub-${id}`, title: `Paper ${id}`, published: { year: authors[id][1], month: "", day: "" }, authors: [{ family: authors[id][0], given: "A", literal: "", orcid: "" }] },
        })),
      }),
    ),
  );
};

/** The table drawer. */
const DRAWER = '[data-testid="table-drawer"]';
const SCOPES = ['[data-testid="schema-legend"]', '[data-testid="schema-tree"]', DRAWER];
const OVERLAY = ".mc-tooltip, .mc-preview";
/** The retries of a wait on the page: a tooltip shows or hides in tens of milliseconds, and the default retries spread over a second. */
const QUICK = { intervals: [10, 20, 40, 80] };

/** One element the audit hovers and focuses, by the marker `collect` gives it. */
type Found = { at: string; selector: string; name: string; why: string; focusable: boolean; clipped: string[] };

/**
 * Marks each element in the scopes that must show an overlay, and returns them with the faults no hover is needed to
 * find: a `title`, an SVG `<title>`, and an icon-only control or a mark with no accessible name.
 */
const collect = (page: Page, scopes: string[]) =>
  page.evaluate(
    (scopes) => {
      const roots = scopes.flatMap((scope) => [...document.querySelectorAll<HTMLElement>(scope)]);
      const within = (selector: string) => [...new Set(roots.flatMap((root) => [root, ...root.querySelectorAll<Element>(selector)].filter((el) => el.matches(selector))))];
      const hidden = (el: Element) => el.closest("[aria-hidden=true]") !== null;
      const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions) && el.getBoundingClientRect().width > 0;
      const sr = (el: Element) => el.closest(".sr-only") !== null;
      /** The words a sighted reader sees in it, outside `aria-hidden` and screen-reader-only text. */
      const visible = (el: Element) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const words: string[] = [];
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const parent = node.parentElement!;
          if (!hidden(parent) && !sr(parent) && node.textContent!.trim()) words.push(node.textContent!.trim());
        }
        return words;
      };
      const nameOf = (el: Element): string => {
        const label = el.getAttribute("aria-label");
        if (label) return label;
        const by = el.getAttribute("aria-labelledby");
        if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
        // A form control is named by its label.
        const labels = (el as HTMLInputElement).labels;
        if (labels && labels.length > 0) return [...labels].map((label) => label.textContent ?? "").join(" ").trim();
        // A form control, a combobox included, is named by a label, never by the value it shows.
        if (el.matches("input, select, textarea, [role=combobox]")) return "";
        const marks = [...el.querySelectorAll("[role=img][aria-label], svg[aria-label]")].filter((mark) => !hidden(mark)).map((mark) => mark.getAttribute("aria-label"));
        return [...marks, (el.textContent ?? "").trim()].filter(Boolean).join(" ");
      };
      const selectorOf = (el: Element) => {
        const role = el.getAttribute("role");
        const data = [...el.attributes].map((a) => a.name).filter((a) => a.startsWith("data-") && a !== "data-audit" && !a.startsWith("data-react") && a !== "data-rac").sort();
        return `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ""}${data.map((a) => `[${a}]`).join("")}${el.classList.contains("mc-icon-button") ? ".mc-icon-button" : ""}`;
      };
      const faults: string[] = [];
      for (const el of within("[title]")) faults.push(`${selectorOf(el)} "${nameOf(el)}" has a title attribute`);
      for (const el of within("svg title")) faults.push(`${selectorOf(el.closest("svg")!)} holds an SVG <title>`);

      const found = new Map<Element, Found>();
      const add = (el: Element, why: string) => {
        if (found.has(el) || !shown(el) || hidden(el)) return;
        const name = nameOf(el);
        if (!name) return void faults.push(`${selectorOf(el)} (${why}) has no accessible name`);
        const focusable = el.matches("button:not([disabled]), [tabindex]");
        const clippedEl = el as HTMLElement;
        const clipped = why === "clipped" ? visible(clippedEl) : [];
        found.set(el, { at: "", selector: selectorOf(el), name, why, focusable, clipped });
      };
      const CONTROL = "button, a[href], [role=button], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [tabindex]";
      // A form control shows its label beside it, so it needs a name and no overlay of its own.
      const FORM = "input, select, textarea, [role=slider], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=searchbox], [role=textbox]";
      const named = (el: Element) => nameOf(el) !== "";
      for (const el of within(FORM)) {
        if (shown(el) && !hidden(el) && !named(el)) faults.push(`${selectorOf(el)} (form control) has no accessible name`);
      }
      for (const el of within(CONTROL)) {
        if (el.matches(FORM)) continue;
        // An empty grid cell holds nothing to name: it is a stop of the grid's roving focus.
        if (el.matches("[role=gridcell]") && !el.textContent!.trim() && el.children.length === 0) continue;
        if (visible(el).length === 0) add(el, "icon-only");
      }
      // Any text that clips, a truncated label or name, gives its whole words in its own overlay or its control's.
      for (const el of within("*")) {
        const box = el as HTMLElement;
        // Screen-reader-only text is clipped to nothing by design, and no one sees it.
        if (!(box instanceof HTMLElement) || sr(box) || box.scrollWidth <= box.clientWidth + 1) continue;
        if (!["hidden", "clip"].includes(getComputedStyle(box).overflowX)) continue;
        if (![...box.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())) continue;
        const control = box.closest(CONTROL);
        add(control ?? box, "clipped");
      }
      for (const el of within("svg.mc-icon, [role=img]")) {
        if (hidden(el)) continue;
        // A mark inside a control is named by the control's own overlay.
        const control = el.parentElement?.closest("button, [role=button], [role=tab]");
        add(control && !hidden(control) ? control : el, "mark");
      }
      let n = 0;
      for (const [el, item] of found) {
        item.at = `${n++}`;
        el.setAttribute("data-audit", item.at);
      }
      return { faults, found: [...found.values()], missing: scopes.filter((scope) => document.querySelector(scope) === null) };
    },
    scopes,
  );

/**
 * Hides every overlay: focus leaves, and the pointer moves onto the page's heading. React Aria opens a hover's overlay
 * only in pointer modality, which a pointer's move sets and a key press clears, so the pointer moves there in steps,
 * as a hand does, and a hover after a keyboard focus is a pointer's hover again.
 */
const quiet = async (page: Page, settle = true) => {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const box = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.move(box.x + 8, box.y + box.height / 2, { steps: 3 });
  if (settle) await expect.poll(() => page.locator(OVERLAY).count(), QUICK).toBe(0);
};

/**
 * Points at an element where it is drawn, an SVG path at its midpoint along its length and anything else at its
 * centre, scrolled to where the legend or the drawer, fixed over the page, does not cover that point.
 */
const pointAt = async (page: Page, target: Locator) => {
  let point = { x: 0, y: 0 };
  for (const block of ["center", "start", "end"] as const) {
    await target.evaluate((el, block) => el.scrollIntoView({ block, inline: "center", behavior: "instant" }), block);
    // The tree may still be settling into its layout, so the element is pointed at once it holds still.
    let last = "";
    await expect
      .poll(async () => {
        const now = JSON.stringify(await target.boundingBox());
        return now === last || ((last = now), false);
      })
      .toBe(true);
    const at = await target.evaluate((el) => {
      let x: number, y: number;
      if (el instanceof SVGGeometryElement) {
        const on = el.getPointAtLength(el.getTotalLength() / 2);
        ({ x, y } = new DOMPoint(on.x, on.y).matrixTransform(el.getScreenCTM()!));
      } else {
        const box = el.getBoundingClientRect();
        x = box.x + box.width / 2;
        y = box.y + box.height / 2;
      }
      const hit = document.elementFromPoint(x, y);
      const over = ['[data-testid="schema-legend"]', '[data-testid="table-drawer"]'].some((fixed) => hit?.closest(fixed) && !el.closest(fixed));
      return { x, y, over };
    });
    point = at;
    if (!at.over) break;
  }
  await page.mouse.move(point.x, point.y, { steps: 4 });
};

/**
 * The words of the overlay that belongs to the audited element `at`, one space between each, or null while it shows
 * none. A preview describes its trigger: it is the element's when the first element the pointer hits at the element's
 * centre, past any overlay drawn over it, sits in a trigger that names it in `aria-describedby`. A tooltip is hidden
 * from assistive technology and describes nothing, so it belongs to the element it sits against: on the side its
 * `data-placement` names, clear of the element by no more than a tooltip's offset, and where React Aria places a
 * tooltip centred on it, pinned inside the viewport's margin. An overlay the element names wins over one it merely
 * sits against, and the nearer over the farther.
 */
const ownOverlay = (page: Page, at: string) =>
  page.evaluate(
    ([at, overlay]) => {
      const target = document.querySelector(`[data-audit="${at}"]`);
      if (!target) return null;
      const aim = target.getBoundingClientRect();
      const [cx, cy] = [aim.x + aim.width / 2, aim.y + aim.height / 2];
      // The first element the pointer hits at the centre, past any overlay drawn over it.
      const hit = document.elementsFromPoint(cx, cy).find((el) => el.closest(overlay) === null);
      const described = (el: Element) =>
        el.id !== "" && hit !== undefined && hit.closest(`[aria-describedby~="${CSS.escape(el.id)}"]`) !== null;
      const SLACK = 16;
      // React Aria keeps an overlay this far inside the viewport.
      const MARGIN = 12;
      // How far the tooltip sits from the element along its placement axis, or null where it is not against it.
      const gap = (el: Element) => {
        if (!el.matches(".mc-tooltip")) return null;
        const box = el.getBoundingClientRect();
        const side = el.getAttribute("data-placement");
        const [wide, high] = [document.documentElement.clientWidth, document.documentElement.clientHeight];
        const vertical = side === "top" || side === "bottom";
        const [lo, hi, mid, limit] = vertical ? [box.left, box.right, cx, wide] : [box.top, box.bottom, cy, high];
        const width = hi - lo;
        const placed = Math.min(Math.max(mid - width / 2, MARGIN), limit - MARGIN - width);
        if (Math.abs(lo - placed) > 4) return null;
        const along = side === "top" ? aim.y - box.bottom : side === "bottom" ? box.y - aim.bottom : side === "left" ? aim.x - box.right : side === "right" ? box.x - aim.right : NaN;
        // One-sided: the tooltip clears the element by its offset and does not cover it.
        return along >= -2 && along <= SLACK ? along : null;
      };
      const matches = [...document.querySelectorAll(overlay)].filter((el) => described(el) || gap(el) !== null);
      // The overlay the element names, then the nearest to it.
      matches.sort((a, b) => Number(described(b)) - Number(described(a)) || (gap(a) ?? SLACK) - (gap(b) ?? SLACK));
      const own = matches[0];
      return own ? (own.textContent ?? "").replace(/\s+/g, " ") : null;
    },
    [at, OVERLAY] as const,
  );
/** Waits for the element's own overlay, and returns whether it showed. */
const showsOwn = (page: Page, at: string) =>
  expect.poll(() => ownOverlay(page, at), { timeout: 2000, ...QUICK }).not.toBeNull().then(() => true, () => false);

/**
 * Runs the audit over `scopes`, by default the legend, the tree and the drawer, whichever are open: each element it
 * needs is hovered and, where it takes focus, focused from the keyboard, and must show a tooltip or a preview of its
 * own, one linked to it as `ownOverlay` says, and not another element's still open along the pointer's path; a
 * clipped button's must hold its words whole. Scopes passed must each match an element, and hold at least one element
 * to check between them. An element is checked once for each pair of selector and accessible name across the walk,
 * kept in `seen`.
 */
async function audit(page: Page, seen: Set<string>, scopes?: string[]) {
  await quiet(page);
  const { faults, found, missing } = await collect(page, scopes ?? SCOPES);
  if (scopes !== undefined) {
    expect(missing, "every scope of the audit matches an element").toEqual([]);
    expect(found.length, "the scopes hold at least one element to check").toBeGreaterThan(0);
  }
  for (const item of found) {
    const key = `${item.selector} ${item.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const target = page.locator(`[data-audit="${item.at}"]`);
    const said = `${item.selector} "${item.name}" (${item.why})`;
    await pointAt(page, target);
    const hovered = await showsOwn(page, item.at);
    if (!hovered) faults.push(`${said} shows no tooltip or preview on hover`);
    else if (item.clipped.length > 0) {
      // The pointer's path may open another overlay, as a tab's preview, which closes as this one opens.
      const lostWords = async () => {
        const words = (await ownOverlay(page, item.at)) ?? "";
        return item.clipped.filter((piece) => !words.includes(piece.replace(/\s+/g, " ")));
      };
      const lost = await expect.poll(async () => (await lostWords()).length, { timeout: 2000, ...QUICK }).toBe(0).then(() => [], () => lostWords());
      if (lost.length > 0) faults.push(`${said} is clipped, and its overlay leaves out ${JSON.stringify(lost)}`);
    }
    await quiet(page);
    if (!item.focusable) continue;
    // A key press on the page's body puts React Aria in keyboard modality, so the focus that follows is a keyboard
    // focus; React Aria leaves modifier keys out, and a letter does nothing on the body.
    await page.keyboard.press("q");
    await target.focus();
    const focused = await showsOwn(page, item.at);
    if (!focused) faults.push(`${said} shows no tooltip or preview on keyboard focus`);
    // The next element's own overlay is told from this one's by `ownOverlay`, so this one need not have closed.
    await quiet(page, false);
  }
  await page.evaluate(() => document.querySelectorAll("[data-audit]").forEach((el) => el.removeAttribute("data-audit")));
  expect(faults, "every control and mark names itself on hover and focus").toEqual([]);
}

const drawer = (page: Page) => page.getByTestId("table-drawer");
const grid = (page: Page) => page.getByTestId("rows-grid");
const dial = (page: Page) => page.getByRole("slider", { name: "Density" });
/** A head's sort-and-filter button, whose name goes on to say its sort and filter. */
const slot = (page: Page, name: string) => grid(page).getByRole("button", { name: new RegExp(`^Sort and filter ${name}( · |$)`) });
const openPanel = async (page: Page, name: string) => {
  await slot(page, name).click();
  const panel = page.getByRole("dialog", { name, exact: true });
  await expect(panel).toBeVisible();
  return panel;
};
const closePanel = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.locator(".mc-popover")).toHaveCount(0);
};
const load = async (page: Page) => {
  await serve(page);
  await page.goto("/topics/t1/topic-review/schema");
  await expect(page.locator("button[data-table]")).toHaveText(["study", "arm", "dose"]);
};
/** Opens every "+n more" and foot of the Mapping graph. */
const openToggles = async (page: Page) => {
  const closed = drawer(page).locator('[data-testid="mapping-graph"] :is(button[data-more], button[data-empty])[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
};

test.describe("every control and mark on the Schema page names itself on hover and keyboard focus", () => {
  // The walk is cut into parts that run in parallel: each is a long run of hovers a tooltip's delay paces.
  test.describe.configure({ timeout: 240_000 });

  test("through the legend, tree and Mapping", async ({ page }) => {
    const seen = new Set<string>();
    await load(page);
    // The tree lands with every tab opened.
    await expect(page.locator('button[data-tab][aria-expanded="false"]')).toHaveCount(0);
    await audit(page, seen);

    await page.locator('button[data-table="arm"]').click();
    await expect(page.getByTestId("mapping-graph")).toBeVisible();
    await openToggles(page);
    await audit(page, seen);
  });

  test("through Rows at each density", async ({ page }) => {
    const seen = new Set<string>();
    await load(page);
    await page.locator('button[data-table="arm"]').click();
    await drawer(page).getByRole("tab", { name: "Rows" }).click();
    await expect(grid(page)).toBeVisible();
    for (const level of [0, 1, 2]) {
      await dial(page).fill(String(level));
      await audit(page, seen, [DRAWER]);
    }
  });

  test("through Rows sorted, filtered, grouped, joined and pinned", async ({ page }) => {
    // The pin pressed below is checked unpinned in the densities' test, where it is audited as the walk always did.
    const seen = new Set<string>(["button[data-col].mc-icon-button Pin 2021\u00a0Okafor · a1 to compare"]);
    await load(page);
    await page.locator('button[data-table="arm"]').click();
    await drawer(page).getByRole("tab", { name: "Rows" }).click();
    await expect(grid(page)).toBeVisible();
    // A sort, a filter, so a chip shows, a grouping, the parent tables joined, and a row and a column pinned to compare.
    await (await openPanel(page, "amount")).getByRole("radio", { name: "Descending" }).check();
    await closePanel(page);
    await (await openPanel(page, "note")).getByRole("checkbox", { name: KINDS.gap.label, exact: true }).check();
    await closePanel(page);
    await expect(drawer(page).getByRole("group", { name: "Filters" })).toBeVisible();
    await drawer(page).getByLabel("Group rows").selectOption({ label: "Paper" });
    await drawer(page).getByRole("checkbox", { name: "Include parent tables" }).check();
    // Pinned from the keyboard: the tray a pin opens moves the grid under a resting pointer, whose hover then never ends.
    await grid(page).getByRole("button", { name: /^Pin 2021 Okafor · a1 to compare$/ }).press("Enter");
    await grid(page).getByRole("button", { name: /^Pin .*shade to compare$/ }).first().press("Enter");
    await expect(page.getByTestId("compare-tray")).toBeVisible();
    for (const level of [0, 2]) {
      await dial(page).fill(String(level));
      await audit(page, seen, [DRAWER]);
    }
  });
});

test("a card's strip is worded from COLUMN_KINDS, a gap's kind from KINDS, and a gap with no reason reads \"Not given\" from the run's terms", async ({ page }) => {
  await load(page);
  const preview = page.locator(".mc-preview:not([data-exiting])");
  await pointAt(page, page.locator('[data-strip]').first());
  await expect(preview).toContainText("study");
  await expect(preview).toContainText("2 rows");
  await expect(preview).toContainText("key field · 1 field");
  await quiet(page);
  await page.locator('button[data-table="arm"]').click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await dial(page).fill("0");
  // A gap with no reason reads its kind's word beside "Not given".
  await pointAt(page, grid(page).locator(`[data-row] button:has([aria-label="${KINDS.gap.label}"])`).nth(1));
  await expect(preview.locator("[data-details-kind]")).toHaveText(KINDS.gap.label);
  await expect(preview).toContainText("Not given");
});

test("a filter chip's remove control names itself on hover", async ({ page }) => {
  await load(page);
  await page.locator('button[data-table="arm"]').click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  await (await openPanel(page, "note")).getByRole("checkbox", { name: KINDS.gap.label, exact: true }).check();
  await closePanel(page);
  // The chip bar alone: this spec's walk of the whole page takes longer than a spec's timeout.
  const bar = drawer(page).getByRole("group", { name: "Filters" });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: /^Remove filter/ })).toBeVisible();
  await audit(page, new Set(), [`${DRAWER} [role=group][aria-label="Filters"]`]);
});

test("a head's sort-and-filter opener names itself on hover, with its sort and filter", async ({ page }) => {
  await load(page);
  await page.locator('button[data-table="arm"]').click();
  await drawer(page).getByRole("tab", { name: "Rows" }).click();
  // The heads alone: a walk of the whole page takes longer than a spec's timeout.
  await audit(page, new Set(), [`${DRAWER} [data-head]`]);
  await (await openPanel(page, "amount")).getByRole("radio", { name: "Descending" }).check();
  await closePanel(page);
  await expect(slot(page, "amount")).toHaveAccessibleName("Sort and filter amount · sorted descending");
  await pointAt(page, slot(page, "amount"));
  await expect(page.locator(".mc-tooltip")).toHaveText("Sort and filter amount · sorted descending");
});
