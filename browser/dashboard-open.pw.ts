import { apiPrefix as api, Prop_Type, type PropSigned, type TopicSigned } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { pagesOf } from "../src/features/topic-dashboard/model/pages";
import { axe, expect, json, recorded, settled, test } from "./app";

test.use({ signedIn: true });

const topic = (id: string, name: string): TopicSigned => ({ id, recorded, authorId: "u1", content: { name, description: "" } });
const publication = (id: string, family: string) => ({
  id,
  recorded,
  identifiers: [],
  title: `A study ${id}`,
  journal: "",
  published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [{ family, given: "A", literal: "", orcid: "" }],
});
const paper = (topicId: string, id: string, family: string) => ({
  id,
  recorded,
  topicId,
  publicationId: `pub-${id}`,
  authorId: "u1",
  publication: publication(`pub-${id}`, family),
});
const statement = (topicId: string, id: string, description: string): PropSigned => ({
  id,
  recorded,
  authorId: "u2",
  content: { topicId, type: Prop_Type.Statement, description },
});
const screen = (topicId: string, id: string, paperId: string): PropSigned => ({
  id,
  recorded,
  authorId: "u2",
  content: { topicId, type: Prop_Type.PaperScreen, description: "", subject: { paperId } },
});

type Served = { papers: unknown[]; props: PropSigned[] };
const served: Record<string, Served> = {
  // Listed out of name order, so the sections show they are sorted.
  t3: { papers: [], props: [] },
  t2: { papers: [paper("t2", "p2", "Jones")], props: [screen("t2", "sc1", "p2")] },
  t1: {
    papers: [paper("t1", "p1", "Smith"), paper("t1", "p3", "Lee")],
    props: [statement("t1", "s1", "Rotations restore soil"), screen("t1", "sc2", "p3")],
  },
};
const names: Record<string, string> = { t1: "Alpha", t2: "Beta", t3: "Gamma" };

/** Serves the member's topics, each with what `served` holds; topic t1's paper read answers 500 while `broken.on`. */
async function serve(page: Page, topicIds: string[], broken = { on: false }) {
  const member = (route: Parameters<Parameters<Page["route"]>[1]>[0]) => route.fulfill({ status: 200, ...json({ id: "u1", joined: "2026-03-04T10:00:00Z" }) });
  await page.route(new RegExp(`${api}/topic(\\?.*)?$`), (route) => route.fulfill({ status: 200, ...json({ items: topicIds.map((id) => topic(id, names[id]!)) }) }));
  for (const id of topicIds) {
    const own = served[id]!;
    const at = (path: string) => new RegExp(`${api}/topic/${id}${path}(\\?.*)?$`);
    await page.route(at(""), (route) => route.fulfill({ status: 200, ...json(topic(id, names[id]!)) }));
    await page.route(at("/prop"), (route) => {
      const type = new URL(route.request().url()).searchParams.get("type");
      const items = type === null ? own.props : own.props.filter((prop) => String(prop.content?.type) === type);
      return route.fulfill({ status: 200, ...json({ items }) });
    });
    await page.route(at("/vote"), (route) => route.fulfill({ status: 200, ...json({ items: [] }) }));
    await page.route(at("/member/u1"), member);
    await page.route(at("/paper"), (route) =>
      id === "t1" && broken.on
        ? route.fulfill({ status: 500, contentType: "text/plain", body: "" })
        : route.fulfill({ status: 200, ...json({ items: own.papers }) })
    );
  }
}

const open = (page: Page) => page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Open for you", level: 2 }) });
const hrefs = (links: Locator) => links.evaluateAll((all) => all.map((a) => a.getAttribute("href")));

test("home draws a section per topic with something open, each line leading to where it is done", async ({ page }) => {
  await serve(page, ["t3", "t2", "t1"]);
  await page.goto("/dashboard");
  const card = open(page);
  await expect(card.getByRole("heading", { level: 3 })).toHaveText(["Topic: Alpha", "Topic: Beta"]);
  expect(await hrefs(card.getByRole("heading", { level: 3 }).getByRole("link"))).toEqual([
    "/topics/t1/topic-dashboard",
    "/topics/t2/topic-dashboard",
  ]);
  await expect(card).not.toContainText("Gamma");

  const alpha = card.locator("section").filter({ has: page.getByRole("heading", { name: "Alpha" }) });
  await expect(alpha.locator("summary")).toHaveText([/1 paper has no screening proposed/, /1 screening proposal without your vote/, /1 statement without your vote/]);
  const pages = pagesOf("t1");
  expect(await hrefs(alpha.getByRole("link", { name: /^Open / }))).toEqual([pages.papers, pages.papers, pages.statements]);
  const beta = card.locator("section").filter({ has: page.getByRole("heading", { name: "Beta" }) });
  await expect(beta.locator("summary")).toHaveText([/1 screening proposal without your vote/]);

  await expect(card).not.toContainText("review item");
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("every count opens the entries it counts, each linking to its paper or statement", async ({ page }) => {
  await serve(page, ["t1"]);
  await page.goto("/dashboard");
  const card = open(page);
  const lines = card.locator("details");
  await expect(lines).toHaveCount(3);
  for (const details of await lines.all()) {
    const counted = Number(await details.locator("summary span").first().textContent());
    await details.locator("summary").click();
    await expect(details.locator("ul > li")).toHaveCount(counted);
  }
  expect(await hrefs(lines.nth(0).locator("ul a"))).toEqual([pagesOf("t1").paper("p1")]);
  expect(await hrefs(lines.nth(1).locator("ul a"))).toEqual([pagesOf("t1").paper("p3")]);
  expect(await hrefs(lines.nth(2).locator("ul a"))).toEqual([pagesOf("t1").statements]);
});

test("the table has no vote count, and topic names are underlined links in all three cards", async ({ page }) => {
  await serve(page, ["t2", "t1"]);
  await page.goto("/dashboard");
  await expect(open(page)).toBeVisible();
  // The app creates its store on first load; the topic the member last viewed is written there.
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const request = indexedDB.open("metacensus-store");
        request.onerror = () => fail(request.error);
        request.onsuccess = () => {
          const put = request.result.transaction("metacensus", "readwrite").objectStore("metacensus").put(["t1"], "recentlyViewedTopics");
          put.onsuccess = () => done();
          put.onerror = () => fail(put.error);
        };
      }),
  );
  await page.reload();
  await expect(page.getByRole("columnheader", { name: "Awaiting your vote" })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Joined" })).toBeVisible();
  const card = (name: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name, level: 2 }) });
  for (const scope of [open(page).getByRole("heading", { level: 3 }), card("Your topics").getByRole("row"), card("Recently viewed")]) {
    const link = scope.getByRole("link").first();
    await expect(link).toBeVisible();
    expect(await link.evaluate((a) => getComputedStyle(a).textDecorationLine)).toBe("underline");
  }
});

test.describe("a failed read", () => {
  test.use({ tolerated: [`${api}/topic/t1/paper`] });

  test("a failed paper read keeps the topic's statement line and Try again draws the rest", async ({ page }) => {
    const broken = { on: true };
    await serve(page, ["t2", "t1"], broken);
    await page.goto("/dashboard");
    const alpha = open(page).locator("section").filter({ has: page.getByRole("heading", { name: "Alpha" }) });
    await expect(alpha.getByText("Could not load the papers with no screening proposed and the screening proposals without your vote.")).toBeVisible();
    await expect(alpha.locator("summary")).toHaveText([/1 statement without your vote/]);
    const beta = open(page).locator("section").filter({ has: page.getByRole("heading", { name: "Beta" }) });
    await expect(beta.locator("summary")).toHaveText([/1 screening proposal without your vote/]);
    await expect(beta).not.toContainText("Could not load");
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);

    broken.on = false;
    await alpha.getByRole("button", { name: "Try again" }).click();
    await expect(alpha.locator("summary")).toHaveCount(3);
    await expect(alpha).not.toContainText("Could not load");
  });
});

test("with topics and nothing open, home says so and the table stays", async ({ page }) => {
  await serve(page, ["t3"]);
  await page.goto("/dashboard");
  const card = open(page);
  await expect(card.getByText("Nothing waits on you.")).toBeVisible();
  await expect(card.getByRole("link", { name: "Go to Topics" })).toHaveAttribute("href", "/topics");
  await expect(page.getByRole("link", { name: "Gamma" })).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("with no topics, home offers Go to Topics and Create topic, and draws neither card", async ({ page }) => {
  await serve(page, []);
  await page.goto("/dashboard");
  await expect(page.getByText("You are in no topic yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to Topics" })).toHaveAttribute("href", "/topics");
  await expect(page.getByRole("heading", { name: "Open for you" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your topics" })).toHaveCount(0);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Create topic" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
