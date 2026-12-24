import { apiPrefix as api } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { axe, expect, settled, test } from "./app";
import { alias, arm1, arm2, cases, citrate, enrolled1, enrolled2, followUp, eventsFromArms, matchCitrate, mg, number, printed, serve, sizesCheck, total, totalFromArms, unprinted, type Cell, type File, type Rule } from "./valueRulesCases";

test.use({ signedIn: true, tolerated: [`${api}/topic/t1/runs/r1/working-set`, `${api}/publication/pub1/file/f1`] });

/** The paper's `n`th finding, beneath its group. */
const finding = (page: Page, n = 0) => page.getByRole("treeitem", { level: 2 }).nth(n);

/** Serves one of the shared cases and opens its value; the panel is the region the close button sits in. */
const openCase = async (page: Page, name: keyof typeof cases, cell: Cell = cases[name].cell, file?: File) => {
  const { field, mode, button } = cases[name];
  await serve(page, mode, [cell], field, file);
  return openValue(page, button);
};

const openValue = async (page: Page, name: string) => {
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await finding(page).click();
  await page.getByRole("button", { name, exact: true }).click();
  const panel = page.locator("section", { has: page.getByRole("button", { name: "Close evidence" }) }).last();
  await expect(panel).toBeVisible();
  return panel;
};

const reached = (panel: Locator) => panel.getByRole("heading", { name: "How the extraction reached this value" });
const card = (panel: Locator, quote: string) => panel.getByRole("button", { name: new RegExp(quote) });
const steps = (panel: Locator) => panel.getByRole("list", { name: "Rules in the order applied" }).locator("> li");

test("a value made by one rule shows it on opening: its id, version and the passages it used", async ({ page }) => {
  const panel = await openCase(page, "one-rule");
  await expect(reached(panel)).toBeVisible();
  await expect(panel.getByText("The extraction applied this rule to reach this value.")).toBeVisible();
  const step = steps(panel).first();
  // The exact id is the title, the version beside it as the run gives it; the id is named once.
  await expect(step.getByRole("heading")).toHaveText(/^events_from_arm_counts\s*v1$/);
  await expect(panel.getByText(/total from arms|Version v?1/i)).toHaveCount(0);
  await expect(step.getByRole("list", { name: "Passages events_from_arm_counts used" }).getByRole("button")).toHaveCount(2);
  await expect(card(panel, arm1)).toContainText("Showing in paper");
  await expect(card(panel, arm2)).toContainText("Show in paper");
  await expect(panel.getByText("No source quote recorded")).toHaveCount(0);
  // The tree's own rows label themselves with the value they hold, which is the tree's and not this panel's.
  expect((await axe(page).exclude(".mc-tree-item").analyze()).violations).toEqual([]);
});

test("several rules read as an ordered list in the order given, with the passages a later rule repeats linked to where they show", async ({ page }) => {
  const panel = await openCase(page, "two-rules");
  await expect(panel.getByText("The extraction applied these rules, in this order, to reach this value.")).toBeVisible();
  await expect(steps(panel)).toHaveCount(2);
  await expect(steps(panel).nth(0).getByRole("heading")).toHaveText(/^normalizer_alias\s*v2$/);
  await expect(steps(panel).nth(1).getByRole("heading")).toHaveText(/^vocabulary_match\s*v1$/);
  // A passage under Sources is not shown again: each step holds one short line that names it.
  await expect(panel.getByText(`“${mg}”`, { exact: true })).toHaveCount(1);
  await expect(steps(panel).nth(1).getByRole("button")).toHaveText(/^Used the source above/);
  await expect(steps(panel).nth(1).getByRole("button", { name: new RegExp(`Used the source above.*${mg}`) })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("for a field the paper prints, the rules read as confirming the value", async ({ page }) => {
  const panel = await openCase(page, "stated");
  await expect(panel.getByText("The paper prints this value. The extraction confirmed it with this rule.")).toBeVisible();
  await expect(panel.getByText(/to reach this value/)).toHaveCount(0);
});

test("a list field's rules are the cell's, said of its values", async ({ page }) => {
  await serve(page, "computed", [{ values: [number("40"), number("38")], evidenceKeys: [], derivations: [{ rule: "arm_size_reader", version: "v1", evidenceKeys: ["e1", "e2"] }] }], "arm_sizes");
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await finding(page).click();
  await page.getByRole("button", { name: /40/ }).first().click();
  await expect(page.getByText("The extraction applied this rule to reach these values.")).toBeVisible();
});

test("a rule that names no passage, or no version, says so", async ({ page }) => {
  const panel = await openCase(page, "no-passage");
  await expect(panel.getByText("The extraction names no passage for this rule.")).toHaveCount(1);
  await expect(steps(panel).first().getByRole("heading")).toHaveText(/^normalizer_alias\s*No version given$/);
  await expect(panel.getByText("No source quote recorded")).toHaveCount(0);
});

test("a short line opens the passage it names, and only one thing on the panel says it is showing", async ({ page }) => {
  const panel = await openCase(page, "two-rules");
  const source = card(panel, mg).first();
  await expect(source).toHaveAttribute("aria-pressed", "true");
  const line = panel.getByRole("list", { name: "Passages vocabulary_match used" }).getByRole("button");
  await expect(line).toHaveAttribute("aria-pressed", "false");
  await expect(line).toContainText("Show in paper");
  await expect(panel.getByText("Showing in paper")).toHaveCount(1);
  await line.click();
  await expect(source).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByText("Showing in paper")).toHaveCount(1);
  await expect(page.getByRole("img", { name: `Cited passage: ${mg}` })).toBeVisible();
});

test("with several sources a short line names its source, and a passage no source holds shows in full once", async ({ page }) => {
  const panel = await openCase(page, "several-sources");
  await expect(panel.getByText("Source 2 of 3")).toBeVisible();
  const step = steps(panel).first();
  await expect(step.getByRole("heading")).toHaveText(/^arm-total_from_reported_subgroup_counts\s*v1$/);
  await expect(step.getByText(`“${arm1}”`, { exact: true })).toHaveCount(1);
  await expect(step.getByRole("button", { name: new RegExp(`Used source 2.*${enrolled2}`) })).toBeVisible();
  await expect(panel.getByText(`“${enrolled2}”`, { exact: true })).toHaveCount(1);
  await expect(panel.getByText("Showing in paper")).toHaveCount(1);
});

test("a long rule id wraps on a narrow screen without overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = await openCase(page, "several-sources");
  const title = steps(panel).first().getByRole("heading");
  await expect(title).toBeVisible();
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const box = (await title.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test("a rule's passage other than the value's source takes the selection, and its text shows in the paper's Source text", async ({ page }) => {
  const panel = await openCase(page, "stated", { ...cases.stated.cell, derivations: [printed, sizesCheck] });
  const other = card(panel, enrolled1);
  await expect(other).toHaveAttribute("aria-pressed", "false");
  await expect(other).toContainText("Show in paper");
  await other.click();
  await expect(other).toHaveAttribute("aria-pressed", "true");
  await expect(other).toContainText("Showing in paper");
  await expect(card(panel, total).first()).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Source text" }).click();
  await expect(page.getByText(enrolled1).last()).toBeVisible();
});

// A result served before the field existed holds no `derivations`; one served with it holds an empty list. The app cannot tell them from a run that names no rule.
for (const [served, derivations] of [["without the field", undefined], ["with it empty", [] as Rule[]]] as const)
  test(`a value with a source and no rules, ${served}, shows its sources and never says that no rule was used`, async ({ page }) => {
    const panel = await openCase(page, "source-only", { ...cases["source-only"].cell, ...(derivations && { derivations }) });
    await expect(panel.getByRole("heading", { name: "Sources" })).toBeVisible();
    await expect(card(panel, mg)).toBeVisible();
    await expect(reached(panel)).toHaveCount(0);
    await expect(panel.getByText(/no rule|none applied|rules applied|rule behind/i)).toHaveCount(0);
    await expect(panel.getByText("No source quote recorded")).toHaveCount(0);
  });

test("a value with neither a source nor a rule says no source quote was recorded, and no more", async ({ page }) => {
  const panel = await openCase(page, "neither");
  await expect(panel.getByText("No source quote recorded.")).toBeVisible();
  await expect(panel.getByText(/no rule|rules/i)).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a value only rules made keeps its Sources section and says its rules hold the passages", async ({ page }) => {
  const panel = await openCase(page, "one-rule");
  await expect(panel.getByRole("heading", { name: "Sources" })).toBeVisible();
  await expect(panel.getByText("This value cites no passage of its own. The rules behind it are below.")).toBeVisible();
  await expect(panel.getByText("No source quote recorded")).toHaveCount(0);
  await expect(card(panel, arm1)).toHaveAttribute("aria-pressed", "true");
});

test.describe("a value several findings share", () => {
  const open = async (page: Page, findings: Cell[]) => {
    await serve(page, "computed", findings, "total_n");
    await page.goto("/topics/t1/topic-review/data?mode=table");
    await page.getByRole("button", { name: /A synthetic paper/ }).click();
    await page.getByRole("treeitem", { level: 1 }).click();
    await page.getByRole("button", { name: "Total N 78", exact: true }).click();
    return page.locator("section", { has: page.getByRole("button", { name: "Close evidence" }) }).last();
  };
  const n78 = { values: [number("78")] };

  test("shows each set of rules with the findings that name it, and the findings that name none", async ({ page }) => {
    const panel = await open(page, [
      { ...n78, evidenceKeys: [], derivations: [printed] },
      { ...n78, evidenceKeys: [], derivations: [totalFromArms] },
      { ...n78, evidenceKeys: [], derivations: [totalFromArms] },
      { ...n78, evidenceKeys: ["e3"] },
    ]);
    await expect(panel.getByText("Same on 4 findings")).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Findings 2, 3" })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Finding 1" })).toBeVisible();
    await expect(panel.getByText("1 of 4 findings name no rule for this value.")).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("counts a passage's findings with the ones that reach it through a rule", async ({ page }) => {
    const panel = await open(page, [
      { ...n78, evidenceKeys: ["e3"] },
      { ...n78, evidenceKeys: [], derivations: [printed] },
      { ...n78, evidenceKeys: [] },
    ]);
    await expect(panel.getByText("cited by 1 of 3 findings, and used by the rules of 1 more")).toBeVisible();
    await expect(panel.getByText("2 of 3 findings cite no source of their own for this value; 1 of them name rules, below.")).toBeVisible();
  });

  test("says the same on all findings once, when they agree", async ({ page }) => {
    const panel = await open(page, [{ ...n78, evidenceKeys: [], derivations: [totalFromArms] }, { ...n78, evidenceKeys: [], derivations: [totalFromArms] }]);
    await expect(panel.getByText("Same on all 2 findings.")).toBeVisible();
    await expect(panel.getByRole("heading", { name: /^Findings? \d/ })).toHaveCount(0);
  });
});

test("the passages are reached and opened by keyboard, and the panel fits a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const panel = await openCase(page, "two-rules");
  const passage = panel.getByRole("list", { name: "Passages vocabulary_match used" }).getByRole("button");
  await passage.focus();
  await expect(passage).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Value and rule shown in the paper" })).toContainText("vocabulary_match");
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

for (const [width, height] of [[1440, 900], [1920, 1080], [390, 844]] as const)
  test(`pressing a passage shows its line in the paper with the value and rule beside it at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const panel = await openCase(page, "two-rules", { ...cases["two-rules"].cell, derivations: [alias, matchCitrate] });
    const own = card(panel, citrate);
    await own.scrollIntoViewIfNeeded();
    await own.click();
    await expect(own).toContainText("Showing in paper");
    // The paper finds the passage by its quote and marks it; the mark is the line itself.
    const line = page.getByRole("img", { name: `Cited passage: ${citrate}` });
    await expect(line).toBeVisible();
    await expect(line).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByText("Not found")).toHaveCount(0);
    // The value and the rule stay with the paper, and Back returns to the pressed line.
    const strip = page.getByRole("group", { name: "Value and rule shown in the paper" });
    await expect(strip).toContainText("Intervention Magnesium · vocabulary_match");
    await expect(strip).toBeInViewport({ ratio: 0.99 });
    if (process.env.SHOTS) {
      await drawn(page);
      // Settled: the scroll has stopped.
      let last = "";
      await expect.poll(async () => { const now = JSON.stringify(await line.boundingBox()); const same = now === last; last = now; return same; }).toBe(true);
      await page.screenshot({ path: `${process.env.SHOTS}/open-${width}x${height}.png` });
    }
    await strip.getByRole("button", { name: "Back to the rules" }).click();
    await expect(own).toBeFocused();
    await expect(own).toBeInViewport({ ratio: 0.99 });
  });

test("pressing a source shows the value without a rule, and Back returns to the sources", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "two-rules");
  const source = card(panel, mg).first();
  await source.click();
  const strip = page.getByRole("group", { name: "Value and rule shown in the paper" });
  await expect(strip).toContainText("Intervention Magnesium");
  await expect(strip).not.toContainText("·");
  await expect(strip).toBeInViewport({ ratio: 0.99 });
  await strip.getByRole("button", { name: "Back to the sources" }).click();
  await expect(source).toBeFocused();
});

test("a source the paper does not print is marked not found, and its card says only that it is showing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "source-only", { ...cases["source-only"].cell, evidenceKeys: ["e5"] });
  const source = card(panel, unprinted);
  await source.click();
  await expect(source).toContainText("Showing in paper");
  await expect(page.getByText("Not found")).toBeVisible();
  await expect(page.getByRole("img", { name: /Cited passage/ })).toHaveCount(0);
  const strip = page.getByRole("group", { name: "Value and rule shown in the paper" });
  await expect(strip).toBeInViewport({ ratio: 0.99 });
  if (process.env.SHOTS) {
    await drawn(page);
    let last = "";
    await expect.poll(async () => { const now = JSON.stringify(await strip.boundingBox()); const same = now === last; last = now; return same; }).toBe(true);
    await page.screenshot({ path: `${process.env.SHOTS}/open-not-found-1440x900.png` });
  }
});

/** The paper has drawn its first page and its text. */
const drawn = async (page: Page) => {
  const first = page.getByRole("region", { name: "Page 1" });
  await expect(first).toBeVisible();
  await expect(first.getByText("had the outcome").first()).toBeVisible();
};

const strip = (page: Page) => page.getByRole("group", { name: "Value and rule shown in the paper" });

test("the strip holds the pressed words and says what the paper search found", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "source-only");
  await card(panel, mg).first().click();
  await expect(strip(page)).toContainText(`“${mg}”`);
  await expect(strip(page)).toContainText("Marked in the paper.");
  await expect(strip(page).getByText(/Searching the paper/)).toHaveCount(0);
});

test("a source whose words are not in the paper says so in the strip", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "source-only", { ...cases["source-only"].cell, evidenceKeys: ["e5"] });
  await card(panel, unprinted).click();
  await expect(strip(page)).toContainText("These words aren't in the paper's text.");
});

test("words that lie in more than one place are marked in none, and the strip says so", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "several");
  await card(panel, followUp).click();
  await expect(strip(page)).toContainText("These words appear in more than one place in the paper, so none is marked.");
  await expect(page.getByRole("img", { name: /Cited passage/ })).toHaveCount(0);
  await expect(page.getByText("Not found")).toHaveCount(0);
  if (process.env.SHOTS) {
    await drawn(page);
    await settled(page);
    await page.screenshot({ path: `${process.env.SHOTS}/open-several-1440x900.png` });
  }
});

test("a table is not searched for as words: the strip says where it is and that it is not marked", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "table");
  await expect(panel.getByRole("button", { name: /Table 2/ }).first()).not.toContainText(/page \d/i);
  await panel.getByRole("button", { name: /Table 2/ }).first().click();
  await expect(strip(page)).toContainText("This is a table (Table 2, Results); it isn't marked in the PDF.");
  // Only a quote's words go in the strip, not a table's raw bars.
  await expect(strip(page)).not.toContainText("| Arm");
  await expect(page.getByText("Not found")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Cited passage/ })).toHaveCount(0);
  if (process.env.SHOTS) {
    await drawn(page);
    await settled(page);
    await page.screenshot({ path: `${process.env.SHOTS}/open-table-1440x900.png` });
  }
});

for (const [file, phrase, sentence] of [
  ["none", "not on record", "This paper has no PDF to search."],
  ["fails", "failing to download", "The PDF couldn't be read, so these words weren't searched for."],
  ["corrupt", "not a PDF", "The PDF couldn't be read, so these words weren't searched for."],
] as const)
  test(`a paper whose file is ${phrase} says so in the strip, and never searches for ever`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const panel = await openCase(page, "source-only", undefined, file);
    await card(panel, mg).first().click();
    await expect(strip(page)).toContainText(sentence, { timeout: 20000 });
    await expect(strip(page).getByText(/Searching the paper/)).toHaveCount(0);
    if (file === "corrupt") await expect(page.getByText("Not found")).toHaveCount(0);
    if (process.env.SHOTS && file === "corrupt") await page.screenshot({ path: `${process.env.SHOTS}/open-unreadable-1440x900.png` });
  });

test("a table reads true when the paper has no PDF", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "table", undefined, "none");
  await panel.getByRole("button", { name: /Table 2/ }).first().click();
  await expect(strip(page)).toContainText("This paper has no PDF to search.");
});

test("choosing another value leaves the last value's press behind", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serve(page, "computed", [
    { values: [number("21")], evidenceKeys: [], derivations: [eventsFromArms] },
    { values: [number("22")], evidenceKeys: [], derivations: [totalFromArms] },
  ], "n_events");
  await page.goto("/topics/t1/topic-review/data?mode=table");
  await page.getByRole("button", { name: /A synthetic paper/ }).click();
  await finding(page).click();
  await page.getByRole("button", { name: "21", exact: true }).click();
  const panel = page.locator("section", { has: page.getByRole("button", { name: "Close evidence" }) }).last();
  await card(panel, arm1).click();
  await expect(strip(page)).toContainText("21");
  await finding(page, 1).click();
  await page.getByRole("button", { name: "22", exact: true }).click();
  await expect(strip(page)).toHaveCount(0);
  // Coming back to the first value finds no press of its own to revive.
  await finding(page).click();
  await page.getByRole("button", { name: "21", exact: true }).click();
  await expect(strip(page)).toHaveCount(0);
  await card(panel, arm1).click();
  await expect(strip(page)).toContainText("Marked in the paper.");
  await strip(page).getByRole("button", { name: "Back to the rules" }).click();
  await expect(card(panel, arm1)).toBeFocused();
});

test("the paper scrolls without motion when the reader asks for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openCase(page, "two-rules");
  await page.evaluate(() => {
    (window as unknown as { behaviors: unknown[] }).behaviors = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (arg?: boolean | ScrollIntoViewOptions) {
      (window as unknown as { behaviors: unknown[] }).behaviors.push(typeof arg === "object" ? arg.behavior : undefined);
      return original.call(this, arg as ScrollIntoViewOptions);
    };
  });
  await card(panel, mg).first().click();
  await strip(page).getByRole("button", { name: /Back to/ }).click();
  expect(await page.evaluate(() => (window as unknown as { behaviors: unknown[] }).behaviors)).toEqual(["auto", "auto"]);
});

test("a rule naming columns shows each with the row's value, and a column the row lacks by its name alone", async ({ page }) => {
  const panel = await openCase(page, "also-used");
  await expect(steps(panel).first().getByText("Also used: n 40 · age_range")).toBeVisible();
});

test("a value set when the columns changed says so in place of the missing quote", async ({ page }) => {
  const panel = await openCase(page, "migrated");
  await expect(panel.getByText("Set when the columns changed to s002.")).toBeVisible();
  await expect(panel.getByText("No passage was recorded for it.")).toBeVisible();
  await expect(panel.getByText("No source quote recorded")).toHaveCount(0);
});

test("a value without a migration keeps the missing-quote line", async ({ page }) => {
  const panel = await openCase(page, "no-passage", { ...cases["no-passage"].cell, derivations: [], evidenceKeys: [] });
  await expect(panel.getByText("No source quote recorded.")).toBeVisible();
  await expect(panel.getByText("Set when the columns changed")).toHaveCount(0);
});

test("a value set by a migration that has rules shows the note beside them and the rules' passages", async ({ page }) => {
  const panel = await openCase(page, "migrated-ruled");
  await expect(panel.getByText("Set when the columns changed to s002.")).toBeVisible();
  await expect(panel.getByText("No passage was recorded for it.")).toBeVisible();
  await expect(panel.getByText("This value cites no passage of its own. The rules behind it are below.")).toBeVisible();
  await expect(steps(panel).first().getByRole("list", { name: "Passages events_from_arm_counts used" }).getByRole("button")).toHaveCount(2);
});

test("a migrated value that cites a passage of its own shows the passage and no note", async ({ page }) => {
  const panel = await openCase(page, "migrated-cited");
  await expect(card(panel, mg)).toBeVisible();
  await expect(panel.getByText("Set when the columns changed")).toHaveCount(0);
});
