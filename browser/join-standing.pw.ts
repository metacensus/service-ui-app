import { apiPrefix as api, Prop_Type, type TopicList } from "@metacensus/library-api";
import type { BrowserContext, Page } from "@playwright/test";
import { axe, expect, json, recorded, registerPasskey, settled, signUp, tagged, test } from "./app";

test.use({ signedIn: true, tolerated: [`${api}/topic/t1/member`] });

const topics: TopicList = {
  items: [
    {
      id: "t1",
      recorded,
      authorId: "u1",
      content: { name: "Sleep", description: "How sleep shapes memory." },
    },
  ],
};
const person = (id: string, name: string) => ({
  id,
  recorded,
  content: { name, email: "", country: "GB" },
});

/** The reads of topic t1 that hold nothing, as a topic with no members and no props has them. */
async function emptyTopic(page: Page, members: unknown[] = []) {
  await page.route(new RegExp(`${api}/topic(\\?.*)?$`), (route) => route.fulfill(json(topics)));
  await page.route(`**${api}/topic/t1/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1`, (route) => route.fulfill(json(topics.items[0])));
  await page.route(`**${api}/topic/t1/protocol`, (route) =>
    route.fulfill(
      json({
        id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480",
        recorded,
        topicId: "t1",
        sections: [],
      }),
    ),
  );
  await page.route(`**${api}/topic/t1/prop*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: members })));
  await page.route(`**${api}/topic/t1/member/*`, (route) => route.fulfill(json({ id: "u1", recorded })));
}

test("a non-member's dashboard holds the join band and its one Ask to join, with no Open for you card", async ({ page }) => {
  await emptyTopic(page);
  await page.goto("/topics/t1/topic-dashboard");
  await expect(page.getByRole("region", { name: "Join this topic" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask to join" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Open for you" })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("the retired Details address opens the topic's dashboard", async ({ page }) => {
  await emptyTopic(page);
  await page.goto("/topics/t1/topic-details");
  await expect(page).toHaveURL(/\/topics\/t1\/topic-dashboard$/);
});

test("the empty Members panel says where people ask to join, with no link to all its members", async ({ page }) => {
  await emptyTopic(page);
  await page.goto("/topics/t1/topic-dashboard");
  const panel = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Members", level: 2 }) });
  await expect(panel.getByText("No one has joined yet.")).toBeVisible();
  await expect(panel.getByText("People ask to join from Topics or from this page.")).toBeVisible();
  await expect(panel.getByRole("link", { name: /^All \d+ members?$/ })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("when standing cannot be read the join control says so and Try again reads it again", async ({ page }) => {
  await emptyTopic(page);
  let fail = true;
  await page.route(`**${api}/topic/t1/member`, (route) =>
    fail ? route.fulfill({ status: 500, contentType: "text/plain", body: "down" }) : route.fulfill(json({ items: [] })),
  );
  await page.goto("/topics");
  const card = page.getByRole("row").filter({ hasText: "Sleep" });
  await expect(card.getByText("Couldn't check your membership")).toBeVisible({ timeout: 15_000 });
  fail = false;
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(card.getByRole("button", { name: "Ask to join" })).toBeVisible();
  await expect(card.getByText("Couldn't check your membership")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a member's row in the topics list reads Member", async ({ page }) => {
  await emptyTopic(page, [{ id: "u1" }]);
  await page.goto("/topics");
  const row = page.getByRole("row").filter({ hasText: "Sleep" });
  await expect(row.getByText("Member", { exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "Ask to join" })).toHaveCount(0);
});

const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

async function proposeAndVote({ context, page }: { context: BrowserContext; page: Page }) {
  await registerPasskey(context, page);
  await signUp(page);
  await emptyTopic(page, [{ id: "u1" }]);
  const users = {
    items: [person("u1", "Test User"), person("u2", "Ada Byron")],
  };
  await page.route(`**${api}/user`, (route) => route.fulfill(json(users)));
  await page.route(`**${api}/user/*`, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);
    return route.fulfill(json(users.items.find((user) => user.id === id)));
  });
  await page.route(`**${api}/user/*/key`, (route) => route.fulfill(json({ items: [] })));
  const posts: string[] = [];
  let voteFails = true;
  await page.route(`**${api}/topic/t1/prop`, (route) => {
    if (route.request().method() !== "POST") return route.fulfill(json({ items: [] }));
    posts.push("prop");
    return route.fulfill(
      json({
        id: "p9",
        recorded,
        authorId: "u1",
        content: {
          topicId: "t1",
          type: Prop_Type.UserAdmit,
          description: "x",
          target: { userId: "u2" },
        },
      }),
    );
  });
  await page.route(`**${api}/topic/t1/prop/p9/vote`, (route) => {
    posts.push("vote");
    return voteFails
      ? route.fulfill({
          status: 500,
          contentType: "text/plain",
          body: "down",
        })
      : route.fulfill(
          json({
            id: "v1",
            recorded,
            content: { topicId: "t1", propId: "p9", userId: "u1" },
          }),
        );
  });

  await page.goto("/topics/t1/topic-members");
  await page.getByRole("button", { name: "Propose an admission" }).click();
  const dialog = page.getByRole("dialog", { name: "Propose an admission" });
  await dialog.getByLabel("Person").selectOption({ label: tagged("u2", "Ada Byron") });
  await dialog.getByLabel("Why admit them").fill("Ada screens papers.");
  await expect(dialog.getByRole("button", { name: "Propose admission", exact: true })).toBeVisible();
  await noOverflow(page);
  await dialog.getByRole("button", { name: "Propose and vote for" }).click();

  await expect(dialog.getByText(/The admission is proposed\./)).toBeVisible();
  await expect.poll(() => posts).toEqual(["prop", "vote"]);
  await expect(dialog.getByRole("button", { name: "Propose admission", exact: true })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await noOverflow(page);

  voteFails = false;
  await dialog.getByRole("button", { name: "Vote For again" }).click();
  await expect(dialog).toBeHidden();
  expect(posts).toEqual(["prop", "vote", "vote"]);
}

/** A non-member of t1 asks to join from the Papers page, with a note. */
async function askWithNote({ context, page }: { context: BrowserContext; page: Page }) {
  await registerPasskey(context, page);
  await signUp(page);
  await emptyTopic(page);
  const posts: { content: { description: string; target: { userId: string } } }[] = [];
  await page.route(`**${api}/topic/t1/prop`, (route) => {
    if (route.request().method() !== "POST") return route.fulfill(json({ items: [] }));
    const body = route.request().postDataJSON();
    posts.push(body);
    return route.fulfill(json({ id: "p1", recorded, authorId: "u1", content: { ...body.content } }));
  });
  await page.goto("/topics/t1/topic-papers");
  const band = page.getByRole("region", { name: "Join this topic" });
  await expect(band).toBeVisible();
  await expect(band.getByText("Only the topic's members vote on its statements and papers.")).toBeVisible();
  await noOverflow(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await band.getByLabel("Note for the members (optional)").fill("I screen sleep trials.");
  await band.getByRole("button", { name: "Ask to join" }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].content.description).toBe("I screen sleep trials.");
  expect(posts[0].content.target.userId).toBe("u1");
}

test("a non-member asks to join from a topic page with a note", askWithNote);

test("a member sees no join band", async ({ context, page }) => {
  await registerPasskey(context, page);
  await signUp(page);
  await emptyTopic(page, [{ id: "u1" }]);
  await page.route(`**${api}/user/*`, (route) => route.fulfill(json(person("u1", "Test User"))));
  await page.route(`**${api}/user/*/key`, (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-papers");
  await expect(page.getByRole("heading", { name: "Sleep" }).first()).toBeVisible();
  await settled(page);
  await expect(page.getByRole("region", { name: "Join this topic" })).toHaveCount(0);
});

test.describe("propose and vote for", () => {
  test.use({ tolerated: ["/topic/t1/prop/p9/vote"] });
  test("signs the proposal and a For vote, and a failed vote is retried alone", proposeAndVote);
});

test.describe("at 375px", () => {
  test.use({ viewport: { width: 375, height: 800 }, tolerated: ["/topic/t1/member", "/topic/t1/prop/p9/vote"] });

  test("a failed read's Try again row and the Member chip fit and pass axe", async ({ page }) => {
    await emptyTopic(page);
    let fail = true;
    await page.route(`**${api}/topic/t1/member`, (route) =>
      fail ? route.fulfill({ status: 500, contentType: "text/plain", body: "down" }) : route.fulfill(json({ items: [{ id: "u1" }] })),
    );
    await page.goto("/topics");
    const row = page.getByRole("row").filter({ hasText: "Sleep" });
    await expect(row.getByText("Couldn't check your membership")).toBeVisible({ timeout: 15_000 });
    await noOverflow(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
    fail = false;
    await row.getByRole("button", { name: "Try again" }).click();
    await expect(row.getByText("Member", { exact: true })).toBeVisible();
    await noOverflow(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("the propose dialog fits and passes axe", proposeAndVote);

  test("the join band fits and a note is sent", askWithNote);
});
