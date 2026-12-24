import { apiPrefix as api } from "@metacensus/library-api";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { methodology } from "../src/features/analysis/model/fixtures";
import { expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

test("the stage bar's Analysis link reopens the list's last view, and only for its topic", async ({ page }) => {
  await page.route(`**${api}/topic/**`, (route) => route.fulfill(json({ items: [] })));
  await serveFake(page, createFake());
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill(json(methodology)));
  const stages = page.getByRole("navigation", { name: "Topic stages" });

  await page.goto("/topics/t1/topic-analysis?view=status");
  await expect(stages.getByRole("link", { name: "Analysis" })).toHaveAttribute("aria-current", "page");
  await stages.getByRole("link", { name: "Papers" }).click();
  await expect(page).toHaveURL(/topic-papers/);
  await expect(stages.getByRole("link", { name: "Analysis" })).toHaveAttribute("href", /topic-analysis\?view=status$/);
  await stages.getByRole("link", { name: "Analysis" }).click();
  await expect(page).toHaveURL(/topic-analysis\?view=status$/);

  await page.goto("/topics/t2/topic-papers");
  await expect(stages.getByRole("link", { name: "Analysis" })).toHaveAttribute("href", /\/topics\/t2\/topic-analysis$/);
});
