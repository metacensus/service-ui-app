import { apiPrefix as api } from "@metacensus/library-api";
import { createFake } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { STALE_SPECS, staleFixture } from "../src/features/workbench/your-data/staleFixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) =>
  page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })),
);

const CASES = [
  { name: "an outcome field", spec: STALE_SPECS.clause, says: /^Outcome names “.+”, which this run no longer holds\./ },
  { name: "a filter's field", spec: STALE_SPECS.filter, says: /^A filter names “.+”, which this run no longer holds\./ },
  { name: "a counts field", spec: STALE_SPECS.counts, says: /^The events count names “.+” and the total count names/ },
] as const;

for (const { name, spec, says } of CASES)
  test(`a saved analysis naming ${name} the run lacks says which, and removing it is one save`, async ({ page }) => {
    const fake = createFake({ fixture: staleFixture() });
    await serveFake(page, fake);
    await page.goto(`/topics/t1/topic-workbench/${spec}`);
    const yourData = page.getByRole("region", { name: "Your data" });
    const alert = yourData.getByRole("note").filter({ hasText: "no longer holds" });
    await expect(alert).toContainText(says);
    await expect(yourData.getByText("This run no longer has this field").first()).toBeVisible();
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
    const saved = () => fake.state().specs.filter((s) => s.id === spec).at(-1)!;
    const before = saved().revision;
    await alert.getByRole("button", { name: "Remove it" }).or(alert.getByRole("button", { name: "Remove them" })).click();
    await expect(alert).toHaveCount(0);
    expect(saved().revision).toBe(before + 1);
  });
