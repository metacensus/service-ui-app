import { apiPrefix as api, type Paper, type Publication } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { namesOf } from "../src/features/workbench/fake/papers";
import { FixtureBuilder, LEFT_OUT_PLAN, TWO_ESTIMATES_PLAN } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 1000 } });

/** Where the screenshots of a result of two estimates and its comparison go, when a person asks for them. */
const shots = process.env.WORKBENCH_SHOTS;

const TITLES = { "paper-1": "Trial A", "paper-2": "Trial B", "paper-3": "Trial C", "paper-4": "Trial D" };
const NAMES = namesOf(TITLES);

const paper = (id: string, title: string): Paper => ({
  id,
  recorded: "2026-01-02T00:00:00Z",
  topicId: "t1", publicationId: `pub-${id}`, authorId: "u1",
  publication: { id: `pub-${id}`, recorded: "2026-01-01T00:00:00Z", identifiers: [], title, journal: "", published: "2021", abstract: "", authors: [] } satisfies Publication,
});

/** Opens the exploration `spec`, whose plan the fixture sets to `plan`. */
async function open(page: Page, spec: string, plan: typeof TWO_ESTIMATES_PLAN, build: (b: FixtureBuilder) => FixtureBuilder) {
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: Object.entries(TITLES).map(([id, title]) => paper(id, title)) }) }),
  );
  const built = build(new FixtureBuilder().spec(spec, { confirmed: true })).build();
  await serveFake(page, createFake({ fixture: { ...built, specs: built.specs.map((s) => ({ ...s, plan })) } }));
  await page.goto(`/topics/t1/topic-workbench/${spec}`);
  const canvas = page.getByRole("region", { name: "Canvas" });
  return { canvas, shelf: canvas.getByRole("tablist", { name: "Results" }), result: canvas.getByRole("region", { name: "Result", exact: true }) };
}

test("switching between a result of one estimate and one of two keeps a tab selected, and the estimate chosen once", async ({ page }) => {
  const { shelf, result } = await open(page, "sx", TWO_ESTIMATES_PLAN, (b) => b.analysis("a1", "sx", "Complete").analysis("a2", "sx", "TwoEstimates"));
  await expect(shelf.getByRole("tab")).toHaveCount(2);
  const findings = result.getByRole("tablist", { name: /findings/ });
  const forest = result.getByRole("figure");

  for (const [from, to] of [["Result 2", "Result 1"], ["Result 1", "Result 2"], ["Result 2", "Result 1"]] as const) {
    await shelf.getByRole("tab", { name: new RegExp(from) }).click();
    await expect(findings.getByRole("tab", { selected: true })).toHaveText("Forest");
    await findings.getByRole("tab", { name: "Data" }).click();
    await shelf.getByRole("tab", { name: new RegExp(to) }).click();
    await expect(findings.getByRole("tab", { selected: true })).toHaveText("Forest");
    await expect(forest).toBeVisible();
  }

  await shelf.getByRole("tab", { name: /Result 2/ }).click();
  await expect(findings.getByRole("tab")).toHaveText(["Forest", "Heterogeneity", "Leave one out", "Data"]);
  await expect(result.getByRole("img", { name: "Pooled: 1.80 (95% CI 1.30 to 2.40)" })).toBeVisible();
  await result.getByRole("group", { name: "Estimate shown below" }).getByText("Fixed effect · step s3").click();
  await expect(result.getByRole("radio", { name: /Fixed effect/ })).toBeChecked();
  await expect(findings.getByRole("tab", { selected: true })).toHaveText("Forest");
  await expect(result.getByRole("img", { name: "Pooled: 1.60 (95% CI 1.20 to 2.10)" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

/** The text of each part of a shelf tab that runs past the tab's bottom or right edge, or the underline beneath its last line. */
const cutOff = (shelf: Locator) =>
  shelf.getByRole("tab").evaluateAll((tabs) =>
    tabs.flatMap((el) => {
      const box = el.getBoundingClientRect();
      const underline = box.bottom - parseFloat(getComputedStyle(el).borderBottomWidth);
      const past = (part: Element) => part.getBoundingClientRect().bottom > underline || part.getBoundingClientRect().right > box.right + 1;
      return [el, ...el.querySelectorAll("span")]
        .filter((part) => part.scrollHeight > part.clientHeight || part.scrollWidth > part.clientWidth + 1 || (part !== el && past(part)))
        .map((part) => part.textContent);
    }),
  );

test("a shelf tab of two estimates names no model, and puts +1 more on a line of its own, nothing cut off at its width", async ({ page }) => {
  const { shelf } = await open(page, "sx", TWO_ESTIMATES_PLAN, (b) => b.analysis("a1", "sx", "Complete").analysis("a2", "sx", "TwoEstimates"));
  const tab = shelf.getByRole("tab", { name: /Result 2/ });
  await expect(tab.locator("span").first()).toHaveText("Result 2");
  await expect(shelf.getByRole("tab", { name: /Result 1/ }).locator("span").first()).toHaveText("Result 1 · Random effects (REML)");
  await expect(tab).toContainText("+1 more");
  expect(await cutOff(shelf)).toEqual([]);
  const more = await tab.getByText("+1 more").boundingBox();
  const value = await tab.getByText("OR 1.80 (1.30–2.40)").boundingBox();
  expect(more!.y).toBeGreaterThan(value!.y);
});

test("a result that left a study out of one estimate says which estimate, and names no study the other left out", async ({ page }) => {
  const { result } = await open(page, "sy", LEFT_OUT_PLAN, (b) => b.analysis("a1", "sy", "LeftOutOfOne"));
  await expect(result.getByText(`Left out of Fixed effect · step s5: ${NAMES["paper-3"]}. The agent declined to pool.`, { exact: true })).toBeVisible();
  await expect(result.getByText("Left out of Random effects")).toHaveCount(0);
});

test("the longest model name the app writes fits a selected shelf tab beside a tab of two estimates", async ({ page }) => {
  const longest = TWO_ESTIMATES_PLAN.map((s) => (s.step === "s1" ? { ...s, params: [{ name: "effect_sizes", value: "s0" }, { name: "method", value: "random_effects" }, { name: "tau_squared", value: "dersimonian_laird" }] } : s));
  const { shelf } = await open(page, "sx", longest, (b) =>
    [...Array(10).keys()].reduce((built, i) => built.analysis(`a${i + 1}`, "sx", i === 8 ? "TwoEstimates" : "Complete"), b),
  );
  const tab = shelf.getByRole("tab", { name: /Result 10/ });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab.locator("span").first()).toHaveText("Result 10 · Random effects (DerSimonian-Laird)");
  await expect(shelf.getByRole("tab", { name: /Result 9/ })).toContainText("+1 more");
  expect(await cutOff(shelf)).toEqual([]);
});

test.describe("a result whose plan cannot be read", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec/sx?revision=1`] });

  test("says so, and shows no heterogeneity", async ({ page }) => {
    const { result } = await open(page, "sx", TWO_ESTIMATES_PLAN, (b) => b.analysis("a1", "sx", "Complete"));
    await page.route(
      (url) => url.pathname.endsWith("/analysis-spec/sx") && url.searchParams.has("revision"),
      (route) => route.fulfill({ status: 404, contentType: "text/plain", body: "not found" }),
    );
    await page.reload();
    await expect(result.getByText("The plan could not be read, so the model and the heterogeneity are not shown.")).toBeVisible();
    await expect(result.getByRole("tab", { name: /Heterogeneity/ })).toHaveCount(0);
    await expect(result.getByRole("tab", { name: "Forest" })).toBeVisible();
  });
});

/** The text of each element shown in `region` that runs past the right edge of `canvas`, unless an ancestor in the region clips it or it sits in `.mc-segments`: library-ui's segmented control keeps each option on one line, so the estimate picker's long names run past a 390px canvas until that control wraps them. */
const pastCanvas = async (region: Locator, canvas: Locator) => {
  const box = (await canvas.boundingBox())!;
  const edge = box.x + box.width;
  return region.evaluate((root, right) => {
    const clipped = (el: Element) => {
      for (let at = el.parentElement; at && at !== root.parentElement; at = at.parentElement) if (getComputedStyle(at).overflowX !== "visible") return true;
      return false;
    };
    return [root, ...root.querySelectorAll("*")]
      .filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > right + 1 && !clipped(el) && !el.closest(".mc-segments"))
      .map((el) => `${el.tagName} ${el.textContent?.slice(0, 40)}`);
  }, edge);
};

for (const width of [1440, 390]) {
  test(`a result of two estimates names the estimate of its summary and each caution, and compares, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 2400 });
    // The headlines hold still, so a screenshot shows their figures.
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { canvas, shelf, result } = await open(page, "sx", TWO_ESTIMATES_PLAN, (b) => b.analysis("a1", "sx", "Complete").analysis("a2", "sx", "TwoEstimates"));
    if (width < 768) await page.getByRole("button", { name: "Fold Stats agent" }).click();
    await shelf.getByRole("tab", { name: /Result 2/ }).click();
    await expect(result.getByText("About Random effects (REML) · step s1", { exact: true })).toBeVisible();
    await expect(result.getByRole("note").filter({ hasText: "Cautions" }).getByRole("listitem")).toHaveText([
      "Random effects (REML) · step s1: Fewer than five studies were pooled.",
      "Random effects (REML) · step s1: Too few studies to measure how much they disagree.",
      "Fixed effect · step s3: Fewer than five studies were pooled.",
      "Fixed effect · step s3: Too few studies to measure how much they disagree.",
    ]);
    expect(await pastCanvas(result, canvas)).toEqual([]);
    expect((await axe(page).analyze()).violations).toEqual([]);
    if (shots) await result.screenshot({ path: `${shots}/result-${width}.png` });

    const picks = canvas.getByRole("group", { name: "Results to compare" });
    for (const n of [1, 2]) await picks.getByRole("checkbox", { exact: true, name: `Compare Result ${n}` }).check();
    await canvas.getByRole("button", { name: "Compare", exact: true }).click();
    const comparison = canvas.getByRole("region", { name: "Comparison" });
    await expect(comparison.getByText("Random effects (REML) · step s1 · first of 2 estimates", { exact: true })).toBeVisible();
    // Side by side where they fit, stacked where they do not.
    const [one, two] = await Promise.all([0, 1].map((n) => comparison.getByRole("group", { name: /forest plot/ }).nth(n).boundingBox()));
    expect(width < 768 ? two!.x === one!.x && two!.y >= one!.y + one!.height : two!.x >= one!.x + one!.width).toBe(true);
    expect(await pastCanvas(comparison, canvas)).toEqual([]);
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
    if (shots) await comparison.screenshot({ path: `${shots}/compare-${width}.png` });
  });
}
