import { apiPrefix as api, type PaperSigned, type Publication } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake } from "../src/features/workbench/fake/fake";
import { FixtureBuilder, LEFT_OUT_PLAN, TWO_ESTIMATES_PLAN } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 1000 } });

const TITLES = { "paper-1": "Trial A", "paper-2": "Trial B", "paper-3": "Trial C", "paper-4": "Trial D" };

const paper = (id: string, title: string): PaperSigned => ({
  id,
  recorded: "2026-01-02T00:00:00Z",
  content: { topicId: "t1", publicationId: `pub-${id}` },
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

test("a shelf tab keeps its whole title and puts +1 more on a line of its own, nothing cut off at its width", async ({ page }) => {
  const { shelf } = await open(page, "sx", TWO_ESTIMATES_PLAN, (b) => b.analysis("a1", "sx", "Complete").analysis("a2", "sx", "TwoEstimates"));
  const tab = shelf.getByRole("tab", { name: /Result 2/ });
  await expect(tab).toContainText("Result 2 · Random effects (REML)");
  await expect(tab).toContainText("+1 more");
  const cut = await shelf.getByRole("tab").evaluateAll((tabs) =>
    tabs.flatMap((el) => {
      const box = el.getBoundingClientRect();
      return [el, ...el.querySelectorAll("span")]
        .filter((part) => part.scrollHeight > part.clientHeight || part.scrollWidth > part.clientWidth + 1 || part.getBoundingClientRect().bottom > box.bottom || part.getBoundingClientRect().right > box.right + 1)
        .map((part) => part.textContent);
    }),
  );
  expect(cut).toEqual([]);
  const more = await tab.getByText("+1 more").boundingBox();
  const value = await tab.getByText("OR 1.80 (1.30–2.40)").boundingBox();
  expect(more!.y).toBeGreaterThan(value!.y);
});

test("a result that left a study out of one estimate says which estimate, and names no study the other left out", async ({ page }) => {
  const { result } = await open(page, "sy", LEFT_OUT_PLAN, (b) => b.analysis("a1", "sy", "LeftOutOfOne"));
  await expect(result.getByText("Left out of Fixed effect · step s4: Trial C.")).toBeVisible();
  await expect(result.getByText("Left out of Random effects")).toHaveCount(0);
  await expect(result.getByText("The agent declined to pool.")).toBeVisible();
});
