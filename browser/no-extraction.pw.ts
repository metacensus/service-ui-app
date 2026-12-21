import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, test } from "./app";

// The nav's Results tab asks for the topic's runs, which this spec leaves unserved.
test.use({ signedIn: true, tolerated: [`${api}/topic/t1/run`, `${api}/topic/t1/protocol`] });

const pages = [
  ["Schema", "/topics/t1/topic-review/schema"],
  ["Data, chat", "/topics/t1/topic-review/data?mode=chat"],
  ["Data, table", "/topics/t1/topic-review/data?mode=table"],
  ["Review", "/topics/t1/topic-review"],
  ["a review unit", "/topics/t1/topic-review/units/u1"],
  ["the results index", "/topics/t1/topic-review/results"],
] as const;

for (const [name, path] of pages) {
  test(`${name} says a topic without an extraction has none, and passes axe`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText("No extraction yet")).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to Papers" })).toHaveAttribute(
      "href",
      "/topics/t1/topic-papers",
    );
    await expect(page.locator("body")).not.toContainText(/DPYD|Comparanda|snapshot/);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
}

test("the results index marks its Results tab current", async ({ page }) => {
  await page.goto("/topics/t1/topic-review/results");
  await expect(page.getByRole("link", { name: "Results", exact: true })).toHaveAttribute("aria-current", "page");
});

test("the flow nav's Extraction link lands on Schema, which says there is no extraction", async ({ page }) => {
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|member|paper)(\\?.*)?$`), (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }),
  );
  await page.goto("/topics/t1/topic-dashboard");
  await page.getByRole("navigation", { name: "Topic stages" }).getByRole("link", { name: "Extraction" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-review\/schema$/);
  await expect(page.getByText("No extraction yet")).toBeVisible();
});

test("a topic with no runs says it has no extraction on the results index", async ({ page }) => {
  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }),
  );
  await page.goto("/topics/t1/topic-review/results");
  await expect(page.getByText("No extraction yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Results", exact: true })).toHaveAttribute("aria-current", "page");
});
