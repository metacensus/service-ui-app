import {
  apiPrefix as api,
  Prop_Type,
  type MemberList,
  type PaperList,
  type Protocol,
  type PropList,
  type TopicSigned,
  type UserSigned,
  type VoteList,
  Vote_Position,
} from "@metacensus/library-api";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const recorded = "2026-01-01T00:00:00Z";
const topic: TopicSigned = { id: "t1", recorded, authorId: "u1", content: { name: "Creatine and cognition", description: "" } };
const props: PropList = {
  items: [
    { id: "q", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.TopicQuestion, description: "Does creatine improve memory?" } },
    { id: "s1", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: "Dose matters." } },
  ],
};
const screening: PropList = {
  items: [
    { id: "ta1", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "Meets the criteria.", subject: { paperId: "p1" } } },
  ],
};
const votes: VoteList = { items: [] };
const propVotes: VoteList = {
  items: [Vote_Position.For, Vote_Position.For, Vote_Position.Against].map((position, i) => ({
    recorded,
    content: { topicId: "t1", propId: "q", userId: `u${i + 2}`, position, explanation: "", citations: [] },
  })),
};
const members: MemberList = { items: [{ id: "u1" }] };
const member: UserSigned = { id: "u1", recorded, content: { name: "Test User", email: "test@example.com", country: "US" } };
const protocol: Protocol = {
  id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480",
  recorded,
  topicId: "t1",
  sections: [{ sectionId: "psec:0192a642-817d-7a3e-a282-d7a282ebd481", title: "PICO", elements: [] }],
};
const papers: PaperList = {
  items: [
    {
      id: "p1",
      recorded,
      topicId: "t1", publicationId: "pub1", authorId: "u1",
      publication: { id: "pub1", recorded, identifiers: [], title: "A trial of creatine", journal: "", published: { year: "2021", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [{ family: "Smith", given: "A", literal: "", orcid: "" }] },
    },
  ],
};

const cards = [
  "Action items",
  "Scientific question",
  "Protocol",
  "Papers",
  "Paper extraction",
  "Analysis and results",
  "Consensus statements",
];

async function stubTopic(page: Page, origin: string) {
  const respond = (path: string, body: unknown) =>
    page.route(`${origin}${api}${path}`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
    );
  const answer = (path: string, query: string, body: unknown) =>
    page.route(`${origin}${api}${path}?${query}`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
    );
  await answer("/topic/t1/prop", `type=${Prop_Type.PaperScreen}`, screening);
  await answer("/topic/t1/prop", `type=${Prop_Type.PaperEligible}`, { items: [] });
  await respond("/topic/t1", topic);
  await respond("/topic/t1/prop", props);
  await respond("/topic/t1/prop/*/vote", propVotes);
  await answer("/topic/t1/vote", "userId=u1", votes);
  await respond("/topic/t1/member", members);
  await respond("/user/u1", member);
  await respond("/topic/t1/protocol", protocol);
  await respond("/topic/t1/paper", papers);
  await respond("/topic/t1/run", { items: [] });
}

test("the topic dashboard leads with action items and passes axe", async ({ page, baseURL }) => {
  await stubTopic(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-dashboard");

  await expect(page.getByRole("listitem").filter({ hasText: /Title and abstract:/ }).getByRole("link", { name: /2021\sSmith/ })).toHaveAttribute("href", "/topics/t1/topic-papers/p1");
  // The shell's header has an h2 of its own, so the order is read among the cards' titles.
  const titles = await page.getByRole("heading", { level: 2 }).allTextContents();
  expect(titles.filter((title) => cards.includes(title))).toEqual(cards);
  await expect(page.getByText("Does creatine improve memory?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit protocol" })).toBeVisible();
  const question = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Scientific question", level: 2 }) });
  await expect(question.getByRole("meter", { name: "For" })).toHaveAttribute("aria-valuetext", "2 of 3 votes");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Dashboard"]);
  expect((await axe(page).analyze()).violations).toEqual([]);
  const outline = await new AxeBuilder({ page }).withRules(["heading-order", "page-has-heading-one"]).analyze();
  expect(outline.violations).toEqual([]);
  await question.getByRole("button", { name: "Vote" }).click();
  await expect(page.getByRole("dialog", { name: "Vote on the scientific question" })).toBeVisible();
});

test("with nothing to act on and no extraction run, the action items are caught up", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  const fulfil = (path: string, body: unknown) =>
    page.route(`${origin}${api}${path}`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
    );
  await fulfil(`/topic/t1/prop?type=${Prop_Type.PaperScreen}`, { items: [] });
  await fulfil("/topic/t1/vote?userId=u1", {
    items: [{ recorded, content: { topicId: "t1", propId: "s1", userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } }],
  });
  await page.goto("/topics/t1/topic-dashboard");

  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Action items", level: 2 }) });
  await expect(card.getByText("You're all caught up")).toBeVisible();
});

test.describe("a non-member on a topic with no protocol", () => {
  test.use({ tolerated: [`${api}/topic/t1/protocol`] });

  test("reads its papers without the members' controls", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await stubTopic(page, origin);
    await page.route(`${origin}${api}/topic/t1/member`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [] }) })
    );
    await page.route(`${origin}${api}/topic/t1/protocol`, (route) =>
      route.fulfill({ status: 404, contentType: "text/plain", body: "" })
    );
    await page.goto("/topics/t1/topic-dashboard");

    await expect(page.getByText("This topic has no protocol yet.")).toBeVisible();
    const papersCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Papers", level: 2 }) });
    await expect(papersCard.getByRole("term")).toHaveCount(3);
    for (const name of ["Create protocol", "Import from PubMed", "Add paper", "Vote"])
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  });
});

test.describe("when the user's own read fails", () => {
  test.use({ tolerated: [`${api}/self`] });

  test("action items offer a retry that reads the user again", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await stubTopic(page, origin);
    let selfAnswers = false;
    await page.route(`${origin}${api}/self`, (route) =>
      selfAnswers ? route.fallback() : route.fulfill({ status: 500, contentType: "text/plain", body: "" })
    );
    await page.goto("/topics/t1/topic-dashboard");

    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Action items", level: 2 }) });
    await expect(card.getByText("Could not load your action items.")).toBeVisible({ timeout: 15_000 });
    selfAnswers = true;
    await card.getByRole("button", { name: "Try again" }).click();
    await expect(card.getByRole("listitem").filter({ hasText: /Title and abstract:/ }).getByRole("link", { name: /2021\sSmith/ })).toBeVisible();
  });
});

test("the toast viewport sits above an open drawer", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  await page.route(`${origin}${api}/topic/t1/prop`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [] }) })
  );
  await page.goto("/topics/t1/topic-dashboard");

  await page.getByRole("button", { name: "Propose a scientific question" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  const layer = (selector: string) =>
    page.evaluate((s) => Number(getComputedStyle(document.querySelector(s)!).zIndex), selector);
  const toasts = await layer("ol[tabindex='-1']");
  const drawerLayer = Number(
    await drawer.evaluate((el) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const z = getComputedStyle(node).zIndex;
        if (z !== "auto") return z;
      }
      return "0";
    })
  );
  expect(drawerLayer).toBeGreaterThan(0);
  expect(toasts).toBeGreaterThan(drawerLayer);
});
