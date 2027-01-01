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
const members: MemberList = { items: [{ id: "u1", joined: "2025-12-01T00:00:00Z" }] };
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
  "Open for you",
  "Scientific question",
  "Protocol",
  "Papers",
  "Consensus statements",
  "Run",
  "Members",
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
  await respond("/topic/t1/question", { items: [] });
  await respond("/topic/t1/vote", { items: [] });
}

test("the topic dashboard leads with what is open for the reader and passes axe", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  // The question's voters are members too, so its split is counted out of all four.
  const voters = ["u2", "u3", "u4"].map((id) => ({ id, joined: "2025-12-01T00:00:00Z" }));
  await page.route(`${origin}${api}/topic/t1/member`, (route) => route.fulfill({ json: { items: [...members.items, ...voters] } }));
  for (const { id } of voters)
    await page.route(`${origin}${api}/user/${id}`, (route) => route.fulfill({ json: { ...member, id, content: { ...member.content, name: `Voter ${id}` } } }));
  await page.goto("/topics/t1/topic-dashboard");

  const open = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Open for you", level: 2 }) });
  await open.getByText("screening proposal without your vote").click();
  await expect(open.getByRole("listitem").filter({ hasText: /Title and abstract:/ }).getByRole("link", { name: /2021\sSmith/ })).toHaveAttribute("href", "/topics/t1/topic-papers/p1");
  // The shell's header has an h2 of its own, so the order is read among the cards' titles.
  const titles = await page.getByRole("heading", { level: 2 }).allTextContents();
  expect(titles.filter((title) => cards.includes(title))).toEqual(cards);
  await expect(page.getByText("Does creatine improve memory?")).toBeVisible();
  const protocolCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Protocol", level: 2 }) });
  await expect(protocolCard.getByRole("link", { name: "Open the protocol" })).toHaveAttribute("href", "/topics/t1/topic-protocol");
  await expect(page.getByRole("button", { name: /^(View|Edit) protocol$/i })).toHaveCount(0);
  const question = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Scientific question", level: 2 }) });
  await expect(question.getByRole("meter", { name: "For" })).toHaveAttribute("aria-valuetext", "2 of 4 members");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Dashboard"]);
  expect((await axe(page).analyze()).violations).toEqual([]);
  const outline = await new AxeBuilder({ page }).withRules(["heading-order", "page-has-heading-one"]).analyze();
  expect(outline.violations).toEqual([]);
  await question.getByRole("button", { name: "Vote" }).click();
  await expect(page.getByRole("dialog", { name: "Vote on the scientific question" })).toBeVisible();
});

const card = (page: Page, title: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name: title, level: 2 }) });

test("each count of the dashboard is in the one card that lists what it counts, and the page passes axe", async ({ page, baseURL }) => {
  await stubTopic(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-dashboard");

  const band = page.getByRole("region", { name: "New in this topic" });
  await expect(band.getByRole("heading", { name: "Since you joined · 1 Dec" })).toBeVisible();
  await expect(band.getByRole("link", { name: "1 paper added" })).toHaveAttribute("href", "/topics/t1/topic-papers");
  await expect(band.getByRole("link", { name: "1 statement proposed" })).toHaveAttribute("href", "/topics/t1/topic-consensus-statements");
  await expect(card(page, "Papers").getByRole("link", { name: "In the topic: 1 paper, in the topic" })).toHaveAttribute("href", "/topics/t1/topic-papers");
  await expect(card(page, "Consensus statements").getByRole("link", { name: "All 1 statement" })).toHaveAttribute("href", "/topics/t1/topic-consensus-statements");
  await expect(card(page, "Members").getByRole("link", { name: "All 1 member" })).toHaveAttribute("href", "/topics/t1/topic-members");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a member's Search PubMed goes to Papers' search and opens no drawer", async ({ page, baseURL }) => {
  await stubTopic(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-dashboard");

  const search = card(page, "Papers").getByRole("link", { name: "Search PubMed" });
  await expect(search).toHaveAttribute("href", "/topics/t1/topic-papers?view=search");
  await expect(page.getByRole("button", { name: "Import from PubMed" })).toHaveCount(0);
  await search.click();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers\?view=search/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a topic that is only papers reads its other cards as empty", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  await page.route(`${origin}${api}/topic/t1/prop`, (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/topics/t1/topic-dashboard");

  await expect(card(page, "Papers").getByRole("link", { name: "In the topic: 1 paper, in the topic" })).toBeVisible();
  await expect(card(page, "Consensus statements").getByText("No statements yet.")).toBeVisible();
  await expect(card(page, "Evidence questions").getByText("No evidence questions yet.")).toBeVisible();
});

test("a new topic has an empty band and empty cards", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  for (const path of ["/topic/t1/prop", "/topic/t1/paper"]) await page.route(`${origin}${api}${path}`, (route) => route.fulfill({ json: { items: [] } }));
  await page.route(`${origin}${api}/topic/t1/member`, (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/topics/t1/topic-dashboard");

  const band = page.getByRole("region", { name: "New in this topic" });
  await expect(band.getByRole("heading", { name: "Last 7 days" })).toBeVisible();
  await expect(band).toContainText("No papers, propositions, votes, runs or members were added.");
  await expect(card(page, "Papers").getByText("The topic's members add its papers.")).toBeVisible();
  await expect(card(page, "Members").getByText("No one has joined yet.")).toBeVisible();
});

test("the selected run and the members read from the records, each linking to its page, and pass axe", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const run = (id: string, name: string, at: string, sealed = true) => ({
    id, recorded: at, topicId: "t1", name, engine: { name: "any-engine", version: "1.2" }, papers: [{ paperId: "p1", outcome: "Extracted" }, { paperId: "p2", outcome: "Failed" }], frames: [], ...(sealed && { seal: {} }),
  });
  await page.route(`${origin}${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [run("r1", "pass-1", "2026-01-02T00:00:00Z"), run("r2", "pass-2", "2026-02-03T00:00:00Z"), run("r3", "pass-3-writing", "2026-02-10T00:00:00Z", false)] }))
  );
  await page.route(`${origin}${api}/topic/t1/run/r2/result*`, (route) => route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: 7 }] })));
  await page.route(`${origin}${api}/topic/t1/run/r2/review-set`, (route) =>
    route.fulfill(
      json({
        items: [
          {
            id: "rs1",
            paperId: "p1",
            reviewItems: ["k1", "k2", "k3"].map((key) => ({ key, kind: "value", selected: true, mandatory: false, seconds: 0, summary: key, evidenceKeys: [], covers: [] })),
          },
        ],
      })
    )
  );
  await page.route(`${origin}${api}/topic/t1/run/r2/judgment`, (route) =>
    route.fulfill(json({ items: [{ id: "j1", runId: "r2", itemKey: "k1" }] }))
  );
  await page.goto("/topics/t1/topic-dashboard");

  const selected = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Run", level: 2 }) });
  await expect(selected.getByRole("link", { name: "pass-3-writing" })).toHaveCount(0);
  await expect(selected.getByRole("link", { name: "pass-2" })).toHaveAttribute("href", "/topics/t1/topic-review");
  await expect(selected).toContainText("3 Feb 2026 · any-engine 1.2");
  await expect(selected.getByRole("meter", { name: "Review items judged" })).toHaveAttribute("aria-valuetext", "1 of 3 review items judged");
  await expect(selected.getByRole("link", { name: "Open the Workbench" })).toHaveAttribute("href", "/topics/t1/topic-workbench");
  const members = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Members", level: 2 }) });
  await expect(members.getByRole("link", { name: /Test User/ }).first()).toHaveAttribute("href", "/topics/t1/topic-members");
  await expect(members).toContainText("joined 1 Dec 2025 · last acted 1 Jan 2026");
  await expect(members).toContainText("You");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("when a read behind the counts fails", () => {
  test.use({ tolerated: [`${api}/topic/t1/run`] });

  test("the band offers a retry and the panels stay", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await stubTopic(page, origin);
    let answers = false;
    await page.route(`${origin}${api}/topic/t1/run`, (route) =>
      answers ? route.fulfill({ json: { items: [] } }) : route.fulfill({ status: 500, contentType: "text/plain", body: "" })
    );
    await page.goto("/topics/t1/topic-dashboard");

    const band = page.getByRole("region", { name: "New in this topic" });
    await expect(band.getByText("Could not load the runs.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Scientific question", level: 2 })).toBeVisible();
    await expect(card(page, "Papers")).toBeVisible();
    answers = true;
    await band.getByRole("button", { name: "Try again" }).click();
    await expect(band.getByText("Could not load the runs.")).toBeHidden();
  });
});

test("with nothing to act on and no extraction run, nothing waits on the reader", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubTopic(page, origin);
  const fulfil = (path: string, body: unknown) =>
    page.route(`${origin}${api}${path}`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
    );
  await fulfil("/topic/t1/vote?userId=u1", {
    items: ["s1", "ta1"].map((propId) => ({ recorded, content: { topicId: "t1", propId, userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } })),
  });
  await page.goto("/topics/t1/topic-dashboard");

  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Open for you", level: 2 }) });
  await expect(card.getByText("Nothing waits on you.")).toBeVisible();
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
    await expect(papersCard.getByRole("link", { name: "In the topic: 1 paper, in the topic" })).toHaveAttribute("href", "/topics/t1/topic-papers");
    await expect(papersCard.getByRole("link", { name: "Title and abstract: 1 paper, no majority yet" })).toBeVisible();
    for (const name of ["Create protocol", "Add paper", "Vote"])
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Search PubMed", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Create protocol", exact: true })).toHaveCount(0);
  });
});

test.describe("when the user's own read fails", () => {
  test.use({ tolerated: [`${api}/self`] });

  test("open items offer a retry that reads the user again", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await stubTopic(page, origin);
    let selfAnswers = false;
    await page.route(`${origin}${api}/self`, (route) =>
      selfAnswers ? route.fallback() : route.fulfill({ status: 500, contentType: "text/plain", body: "" })
    );
    await page.goto("/topics/t1/topic-dashboard");

    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Open for you", level: 2 }) });
    await expect(card.getByText("Could not load what is open for you.")).toBeVisible({ timeout: 15_000 });
    selfAnswers = true;
    await card.getByRole("button", { name: "Try again" }).click();
    await card.getByText("screening proposal without your vote").click();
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
  const toasts = await layer(".mc-toasts");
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
