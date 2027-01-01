import { apiPrefix as api, Prop_Type, type PropList, type VoteList } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { expect, json, recorded, test } from "./app";

test.use({ signedIn: true });

const statement = "Creatine improves short-term memory in adults.";
const props: PropList = {
  items: [{ id: "s1", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: statement } }],
};
const votes: VoteList = { items: [] };

/** Serves the topic's statements, and holds each read of them after the first until `release` is called. */
const holdRefetches = async (page: Page, origin: string) => {
  let reads = 0;
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(`${origin}${api}/topic/t1/prop`, async (route) => {
    if (reads++ > 0) await held;
    await route.fulfill({ status: 200, ...json(props) });
  });
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) => route.fulfill({ status: 200, ...json(votes) }));
  await page.route(`${origin}${api}/topic/t1/member`, (route) => route.fulfill({ status: 200, ...json({ items: [] }) }));
  return release;
};

test("a refetch dims the statements in place, and the list does not unmount", async ({ page, baseURL }) => {
  const release = await holdRefetches(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-consensus-statements");

  const card = page.locator("#statement-s1");
  await expect(card.getByText(statement)).toBeVisible();
  await card.evaluate((node) => node.setAttribute("data-kept", ""));

  // Returning to the tab refetches what it shows.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  const view = page.locator('[aria-busy="true"]', { has: card });
  await expect(view).toBeVisible();
  await expect(view.locator("xpath=..")).toHaveAttribute("data-refreshing", "true");
  await expect(card.getByText(statement)).toBeVisible();

  release();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // The card is the node that was there before the refetch, not a new one drawn after a skeleton.
  await expect(card).toHaveAttribute("data-kept", "");
});
