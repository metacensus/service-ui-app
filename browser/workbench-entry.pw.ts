import { apiPrefix as api, type UserList } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake, type FakeOptions } from "../src/features/workbench/fake/fake";
import { serveFake } from "../src/features/workbench/fake/serve";
import { axe, expect, tagged, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const users: UserList = {
  items: [
    { id: "u1", recorded: "2026-01-01T12:00:00Z", content: { name: "Test User", email: "u1@example.com", country: "US" } },
    { id: "u2", recorded: "2026-01-01T12:00:00Z", content: { name: "Bo Chen", email: "u2@example.com", country: "US" } },
  ],
};

async function serve(page: Page, options?: FakeOptions) {
  await page.route(`**${api}/user`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(users) }),
  );
  await serveFake(page, createFake(options));
}

test("the entry page is one 640px column, with the caller's past explorations first", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-workbench");

  await expect(page.getByRole("heading", { name: "New exploration", level: 1 })).toBeVisible();
  const column = page.getByRole("article");
  const box = (await column.boundingBox())!;
  expect(box.width).toBe(640);
  expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThan(40);

  await expect(page.getByRole("radio", { name: /PLUGS2 run 1/ })).toBeVisible();
  await expect(page.getByText("9 rows · 3 fields · 4 papers")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeDisabled();
  await expect(page.getByText("Fixed for this exploration.")).toBeVisible();

  const list = page.getByRole("list").filter({ has: page.getByRole("link", { name: "One study only" }) });
  await expect(list.getByRole("link")).toHaveText(["One study only", "Does the variant raise toxicity?"]);
  await expect(list.getByRole("link", { name: "One study only" })).toHaveAttribute("href", "/topics/t1/topic-workbench/as3");
  await expect(page.getByText(`PLUGS2 run 1 · Python · 1 result · ${tagged("u1", "Test User")}`)).toBeVisible();
  await expect(page.getByText(`PLUGS2 run 1 · Not run yet · No results · ${tagged("u1", "Test User")}`)).toBeVisible();

  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("Start creates the exploration and opens the Workbench at its id, and Back returns to the entry page", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-workbench");

  await page.getByRole("radio", { name: /PLUGS2 run 2/ }).check({ force: true });
  await page.getByRole("radio", { name: "R", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-workbench\/as-new-1$/);
  await expect(page.getByRole("complementary", { name: "Stats agent" }).getByText("R · fixed")).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-workbench$/);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test.describe("a create the server refuses", () => {
  // The browser logs the create the server refuses.
  test.use({ tolerated: ["/analysis-spec"] });

  test("a refused create says why and stays on the entry page", async ({ page }) => {
    await serve(page);
    await page.route(`**${api}/topic/t1/analysis-spec`, (route) =>
      route.request().method() === "POST" ? route.fulfill({ status: 422, json: { error: "The run has no schema.", code: "invalid_content" } }) : route.fallback(),
    );
    await page.goto("/topics/t1/topic-workbench");
    await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByText("The exploration was not created: The run has no schema.")).toBeVisible();
    await expect(page).toHaveURL(/\/topics\/t1\/topic-workbench$/);
    await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
  });
});

test("an exploration with no question yet is listed as New exploration, and the page passes axe", async ({ page }) => {
  const fake = createFake();
  await serveFake(page, fake);
  await page.route(`**${api}/user`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(users) }));
  await page.goto("/topics/t1/topic-workbench");
  await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/as-new-1$/);
  await page.goBack();
  await expect(page.getByRole("link", { name: "New exploration" })).toHaveAttribute("href", "/topics/t1/topic-workbench/as-new-1");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("Everyone's adds the other members' explorations, named by their owner", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-workbench");

  await expect(page.getByRole("link", { name: "Risk by dose" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Everyone's" }).check({ force: true });
  await expect(page.getByRole("link", { name: "Risk by dose" })).toHaveAttribute("href", "/topics/t1/topic-workbench/as2");
  await expect(page.getByText(`PLUGS2 run 1 · Python · 1 result · ${tagged("u2", "Bo Chen")}`)).toBeVisible();
  await page.getByRole("radio", { name: "Yours" }).check({ force: true });
  await expect(page.getByRole("link", { name: "Risk by dose" })).toHaveCount(0);
});

test("a past exploration opens the Workbench at its address", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-workbench");

  await page.getByRole("link", { name: "One study only" }).click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-workbench\/as3$/);
  await expect(page.getByRole("heading", { name: "One study only", level: 1 })).toBeVisible();
});

test.describe("when the Analysis and Run routes answer 501", () => {
  test.use({ tolerated: [`${api}/topic/t1/analysis-spec`, `${api}/topic/t1/analysis`, `${api}/topic/t1/run`] });

  test("the page says data sets and explorations are not available yet, with no retry", async ({ page }) => {
    await serve(page, { unavailable: true });
    await page.goto("/topics/t1/topic-workbench");

    await expect(page.getByText("Data sets are not available yet.")).toBeVisible();
    await expect(page.getByText("Explorations are not available yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});

test("the topic's flow marks the Workbench as its current stage", async ({ page }) => {
  await serve(page);
  await page.goto("/topics/t1/topic-workbench");
  await expect(page.getByRole("navigation", { name: "Topic stages" }).getByRole("link", { name: "Workbench" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
