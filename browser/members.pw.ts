import { apiPrefix as api, Prop_Type, type PropList, type UserList } from "@metacensus/library-api";
import { axe, expect, json, recorded, settled, test } from "./app";

test.use({ signedIn: true });

const person = (id: string, name: string) => ({ id, recorded, content: { name, email: "", country: "GB" } });
const users: UserList = { items: [person("u1", "Test User"), person("u2", "Ada Byron"), person("u3", "Cy Dee")] };
const props: PropList = {
  items: [
    {
      id: "a1",
      recorded,
      authorId: "u1",
      content: { topicId: "t1", type: Prop_Type.UserAdmit, description: "Cy screens papers.", target: { userId: "u3" } },
    },
  ],
};

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route(`${origin}${api}/topic/t1/prop`, (route) => route.fulfill(json(props)));
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/member`, (route) =>
    route.fulfill(json({ items: [{ id: "u1", joined: "2025-12-01T00:00:00Z" }] }))
  );
  await page.route(`${origin}${api}/user`, (route) => route.fulfill(json(users)));
  await page.route(`${origin}${api}/user/*`, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);
    return route.fulfill(json(users.items.find((user) => user.id === id)));
  });
  await page.route(`${origin}${api}/user/*/key`, (route) => route.fulfill(json({ items: [] })));
});

test("the old Contributors address opens Members, with pending admissions above the members", async ({ page }) => {
  await page.goto("/topics/t1/topic-contributors");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-members$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Members"]);
  await expect(page).toHaveTitle(/^Members/);

  const pending = page.getByRole("region", { name: "Pending admissions" });
  const members = page.getByRole("region", { name: "Members" });
  await expect(pending).toBeVisible();
  await expect(members.getByRole("row").filter({ hasText: "Test User" })).toBeVisible();
  await expect(members.getByText("Ada Byron")).toHaveCount(0);
  const [above, below] = [await pending.boundingBox(), await members.boundingBox()];
  expect(above!.y).toBeLessThan(below!.y);
});

test("the global Contributors address opens Topics and no navigation names it", async ({ page }) => {
  await page.goto("/contributors");
  await expect(page).toHaveURL(/\/topics$/);
  await page.goto("/dashboard");
  for (const scope of [page.getByRole("banner"), page.getByRole("contentinfo")])
    await expect(scope.getByRole("link", { name: "Contributors" })).toHaveCount(0);
});

test("Members passes axe in both colour schemes and does not overflow at 375px", async ({ page }) => {
  await page.goto("/topics/t1/topic-members");
  await expect(page.getByRole("region", { name: "Members" })).toBeVisible();
  await settled(page);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await axe(page).analyze()).violations).toEqual([]);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
