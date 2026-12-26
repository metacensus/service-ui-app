import { apiPrefix as api, Prop_Type, type PropList, type UserList } from "@metacensus/library-api";
import { MAJORITY_RULE } from "../src/features/topic-dashboard/model/tally";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true });

const recorded = "2026-12-01T09:00:00Z";
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const candidate = "user:01936f2a-7b3c-7d4e-8f90-a1b2c3d4e5f6";
const impostor = "user:01936f2a-7b3d-7a11-9c02-5e6f7a8b9c0d";

test("the vote dialog names the candidate by a tag an account with the same name cannot copy", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const person = (id: string, name: string) => ({ id, recorded, content: { name, email: "", country: "GB" } });
  const users: UserList = { items: [person("u1", "Test User"), person(candidate, "Ada Byron"), person(impostor, "Ada Byron")] };
  const props: PropList = {
    items: [
      {
        id: "a1",
        recorded,
        authorId: "u1",
        content: { topicId: "t1", type: Prop_Type.UserAdmit, description: "Ada screens papers.", target: { userId: candidate } },
      },
    ],
  };
  await page.route(`${origin}${api}/topic/t1/prop`, (route) => route.fulfill(json(props)));
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`${origin}${api}/user`, (route) => route.fulfill(json(users)));
  await page.route(`${origin}${api}/user/*`, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);
    return route.fulfill(json(users.items.find((user) => user.id === id)));
  });
  await page.route(`${origin}${api}/user/*/key`, (route) => route.fulfill(json({ items: [] })));

  await page.goto("/topics/t1/topic-members");
  // The table holds the columns it first rendered, before the caller's standing loaded, so "Your vote" is shown by hand.
  const admissions = page.getByRole("region", { name: "Pending admissions" });
  await admissions.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Your vote" }).click();
  await page.keyboard.press("Escape");
  await admissions.getByRole("row").filter({ hasText: "Ada screens papers." }).getByRole("button", { name: "Vote" }).click();

  const dialog = page.getByRole("dialog", { name: /^Vote on admitting/ });
  await expect(dialog).toContainText("Vote on admitting c3d4e5f6 · ");
  await expect(dialog).not.toContainText("7a8b9c0d");
  await expect(dialog.getByText("United Kingdom")).toBeVisible();
  await expect(dialog.getByText("Account created")).toBeVisible();
  await expect(dialog.getByRole("blockquote")).toBeVisible();
  await expect(dialog.getByText("0 admit, 0 do not admit, 0 abstain.")).toBeVisible();
  await expect(dialog.getByText(MAJORITY_RULE)).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
