import { apiPrefix as api, Prop_Type, Vote_Position, type Protocol, type TopicSigned } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const day = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
const topic: TopicSigned = { id: "t1", recorded: ago(200), authorId: "u1", content: { name: "Soil carbon", description: "" } };
const protocol: Protocol = {
  id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480",
  recorded: ago(200),
  topicId: "t1",
  sections: [{ sectionId: "psec:0192a642-817d-7a3e-a282-d7a282ebd481", title: "Scope", elements: [] }],
};
const publication = (id: string, family: string) => ({
  id,
  recorded: ago(200),
  identifiers: [],
  title: `A study ${id}`,
  journal: "",
  published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [{ family, given: "A", literal: "", orcid: "" }],
});
const paper = (id: string, days: number, family: string) => ({
  id,
  recorded: ago(days),
  topicId: "t1",
  publicationId: `pub-${id}`,
  authorId: "u1",
  publication: publication(`pub-${id}`, family),
});
const vote = (userId: string, days: number) => ({
  recorded: ago(days),
  content: { topicId: "t1", propId: "s1", userId, position: Vote_Position.For, explanation: "", citations: [] },
});

type Served = { papers: unknown[]; props: unknown[]; votes: unknown[]; runs: unknown[]; members: unknown[] };

async function serve(page: Page, origin: string, served: Served) {
  const respond = (path: string, body: unknown) =>
    page.route(`${origin}${api}${path}`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }));
  const items = (list: unknown[]) => ({ items: list });
  await respond("/topic/t1", topic);
  await page.route(new RegExp(`${origin}${api}/topic/t1/prop(\\?.*)?$`), (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(items(route.request().url().includes("type=") ? [] : served.props)) })
  );
  await respond("/topic/t1/prop/*/vote", items([]));
  await page.route(new RegExp(`${origin}${api}/topic/t1/vote(\\?.*)?$`), (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(items(route.request().url().includes("userId=") ? [] : served.votes)) })
  );
  await respond("/topic/t1/member", items(served.members));
  await respond("/user/u1", { id: "u1", recorded: ago(200), content: { name: "Test User", email: "test@example.com", country: "US" } });
  await respond("/user/u2", { id: "u2", recorded: ago(200), content: { name: "Second Person", email: "two@example.com", country: "US" } });
  await respond("/topic/t1/protocol", protocol);
  await respond("/topic/t1/paper", items(served.papers));
  await respond("/topic/t1/run", items(served.runs));
  await respond("/topic/t1/question", items([]));
  // The selected run's results and review sets.
  for (const read of ["result", "review-set"])
    await page.route(`${origin}${api}/topic/t1/run/*/${read}*`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(items([])) }));
}

const activity = (page: Page) => page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Activity", level: 2 }) });
const statement = { id: "s1", authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: "Text." } };

test("the activity chart stacks the topic's events by week and the feed lists the newest, both passing axe", async ({ page, baseURL }) => {
  await serve(page, new URL(baseURL!).origin, {
    papers: [paper("p1", 1, "Smith"), paper("p2", 9, "Jones"), paper("p3", 30, "Lee")],
    props: [{ ...statement, recorded: ago(3) }],
    votes: [vote("u1", 2), vote("u2", 2)],
    runs: [{ id: "r1", recorded: ago(5), userId: "u2", topicId: "t1", name: "run", roles: [], papers: [], pins: [], frames: [], seal: {} }],
    members: [{ id: "u1", joined: ago(60) }, { id: "u2", joined: ago(20) }],
  });
  await page.goto("/topics/t1/topic-dashboard");

  const card = activity(page);
  const chart = card.getByRole("group", { name: "Events per week, last 16 weeks" });
  await expect(chart).toBeVisible();
  await expect(chart.getByRole("img", { name: /^1 paper, week of / }).first()).toBeAttached();
  await expect(chart.getByRole("img", { name: /^2 votes, week of / })).toBeAttached();
  await expect(chart.getByRole("img", { name: /^1 run, week of / })).toBeAttached();
  await expect(chart.getByRole("img", { name: /^1 member, week of / })).toHaveCount(2);

  const feed = card.getByRole("list", { name: "Recent events" });
  const items = feed.getByRole("listitem");
  await expect(items).toHaveCount(8);
  await expect(items.first()).toContainText("added");
  await expect(items.first().getByRole("link", { name: /2021\sSmith/ })).toHaveAttribute("href", "/topics/t1/topic-papers/p1");
  await expect(items.first()).toContainText("yesterday");
  await expect(feed.getByRole("link", { name: "2 votes" })).toHaveAttribute("href", "/topics/t1/topic-consensus-statements");
  await expect(feed.getByRole("link", { name: "a run" })).toBeVisible();

  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a new topic says activity starts once papers are added", async ({ page, baseURL }) => {
  await serve(page, new URL(baseURL!).origin, { papers: [], props: [], votes: [], runs: [], members: [] });
  await page.goto("/topics/t1/topic-dashboard");

  const card = activity(page);
  await expect(card.getByText("Activity starts once papers are added to this topic.")).toBeVisible();
  await expect(card.getByRole("link", { name: "Go to papers" })).toHaveAttribute("href", "/topics/t1/topic-papers");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a topic that is only papers charts and lists papers alone", async ({ page, baseURL }) => {
  await serve(page, new URL(baseURL!).origin, { papers: [paper("p1", 4, "Smith"), paper("p2", 40, "Jones")], props: [], votes: [], runs: [], members: [] });
  await page.goto("/topics/t1/topic-dashboard");

  const card = activity(page);
  await expect(card.getByRole("group", { name: "Events per week, last 16 weeks" })).toBeVisible();
  await expect(card.getByRole("list", { name: "Recent events" }).getByRole("listitem")).toHaveCount(2);
  await expect(card.getByRole("img", { name: /votes?, week of/ })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("when a read behind the activity fails", () => {
  test.use({ tolerated: [`${api}/topic/t1/run`] });

  test("the panel offers a retry", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await serve(page, origin, { papers: [paper("p1", 4, "Smith")], props: [], votes: [], runs: [], members: [] });
    let answers = false;
    await page.route(`${origin}${api}/topic/t1/run`, (route) =>
      answers ? route.fulfill({ json: { items: [] } }) : route.fulfill({ status: 500, contentType: "text/plain", body: "" })
    );
    await page.goto("/topics/t1/topic-dashboard");

    const card = activity(page);
    await expect(card.getByText("Could not load the runs, so their events are left out.")).toBeVisible({ timeout: 15_000 });
    answers = true;
    await card.getByRole("button", { name: "Try again" }).click();
    await expect(card.getByRole("group", { name: "Events per week, last 16 weeks" })).toBeVisible();
  });
});
