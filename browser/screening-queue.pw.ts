import {
  apiPrefix as api,
  Identifier_Scheme,
  type Paper,
  Prop_Type,
  type PropSigned,
  type Publication,
  type VoteSigned,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, registerPasskey, settled, signUp, test } from "./app";

test.use({
  tolerated: [`${api}/publication/pub1/version`, `${api}/publication/pub1/file`, `${api}/publication/pub2/version`, `${api}/publication/pub2/file`],
});

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

const publication = (id: string, year: string, family: string): Publication => ({
  id,
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: id === "pub1" ? "12345" : "67890" }],
  title: `A study by ${family}`,
  journal: "Journal of Sleep",
  published: { year, month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract: `${family} found that sleep helps memory.`,
  authors: [{ family, given: "Ada", literal: "", orcid: "" }],
});

/** Two papers, the one added last first in the list: p1 (2021 Smith), then p2 (2019 Jones). */
const papers: Paper[] = [
  { id: "p1", recorded: "2026-01-03T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: publication("pub1", "2021", "Smith") },
  { id: "p2", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub2", authorId: "u1", publication: publication("pub2", "2019", "Jones") },
];

const screening = (id: string, paperId: string): PropSigned => ({
  id,
  recorded: "2026-01-04T00:00:00Z",
  authorId: "u2",
  content: { topicId: "t1", type: Prop_Type.PaperScreen, description: `Paper ${paperId} fits the topic's criteria.`, subject: { paperId } },
});

/** The topic of u1, a member, with a screening proposed on each paper, and the votes each cast is added to. */
async function answerTopic(page: Page, held: { votes: VoteSigned[] }) {
  const props = [screening("s1", "p1"), screening("s2", "p2")];
  await page.route(`**${api}/topic/t1/prop`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const content = route.request().postDataJSON().content;
    const prop: PropSigned = { id: "s3", recorded: "2026-01-06T00:00:00Z", authorId: "u1", content };
    props.push(prop);
    return route.fulfill(json(prop));
  });
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: papers })));
  for (const paper of papers)
    await page.route(`**${api}/topic/t1/paper/${paper.id}`, (route) => route.fulfill(json(paper)));
  for (const id of ["pub1", "pub2"]) {
    await page.route(`**${api}/publication/${id}/version`, (route) => route.fulfill(json({ items: [] })));
    await page.route(`**${api}/publication/${id}/file`, (route) => route.fulfill(json({ items: [] })));
  }
  await page.route(`**${api}/topic/t1/prop?*`, (route) => {
    const paperId = new URL(route.request().url()).searchParams.get("paperId");
    return route.fulfill(json({ items: paperId ? props.filter((prop) => prop.content?.subject?.paperId === paperId) : props }));
  });
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: held.votes })));
  await page.route(`**${api}/topic/t1/prop/*/vote`, (route) => {
    const vote: VoteSigned = { recorded: "2026-01-05T00:00:00Z", content: route.request().postDataJSON().content };
    held.votes.push(vote);
    return route.fulfill(json(vote));
  });
}

test("two waiting papers are screened in sequence, and the last returns to the list", async ({ context, page }) => {
  const held = { votes: [] as VoteSigned[] };
  await registerPasskey(context, page);
  await answerTopic(page, held);
  await signUp(page);

  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("link", { name: "Screen 2 papers waiting on you" }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers\/p1\?screen=queue$/);
  await expect(page.getByRole("heading", { name: /^2021\sSmith$/, level: 1 })).toBeFocused();
  const region = page.getByRole("region", { name: "Screening" });
  await expect(region.getByText(/^Screening papers waiting on you/)).toContainText("2 left");
  await expect(region.getByText("Paper p1 fits the topic's criteria.")).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await region.getByRole("radio", { name: /^For\b/ }).check();
  await region.getByRole("button", { name: "Cast vote" }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers\/p2\?screen=queue$/);
  await expect(page.getByRole("heading", { name: /^2019\sJones$/, level: 1 })).toBeFocused();
  await expect(region.getByText(/^Screening papers waiting on you/)).toContainText("1 left");
  await region.getByRole("radio", { name: /^Against\b/ }).check();
  await region.getByRole("button", { name: "Cast vote" }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers$/);
  await expect(page.getByRole("row", { name: /2021\sSmith/ })).toContainText("Title and abstract: passing (1–0)");
  await expect(page.getByRole("row", { name: /2019\sJones/ })).toContainText("Title and abstract: failing (0–1)");
  await expect(page.getByRole("link", { name: /waiting on you/ })).toHaveCount(0);
  expect(held.votes).toHaveLength(2);
  expect(held.votes[0].content).toMatchObject({ propId: "s1", position: "For" });
  expect(held.votes[1].content).toMatchObject({ propId: "s2", position: "Against" });
});

test("proposing a screening casts its own vote, and the queue steps on", async ({ context, page }) => {
  const held = { votes: [] as VoteSigned[] };
  await registerPasskey(context, page);
  await answerTopic(page, held);
  await signUp(page);

  await page.goto("/topics/t1/topic-papers/p1?screen=queue");
  const region = page.getByRole("region", { name: "Screening" });
  await region.getByRole("button", { name: "Propose another screening" }).click();
  await region.getByRole("button", { name: "Propose and vote" }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers\/p2\?screen=queue$/);
  expect(held.votes[0].content).toMatchObject({ propId: "s3", position: "For" });
});

test("a paper opened from its row's Screening cell is screened in its drawer, over the list, and its vote can be changed", async ({ context, page }) => {
  const held = { votes: [] as VoteSigned[] };
  await registerPasskey(context, page);
  await answerTopic(page, held);
  await signUp(page);

  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: /^Screen 2021\sSmith/ }).click();

  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers\?paper=p1$/);
  const drawer = page.getByRole("dialog", { name: /^2021\sSmith$/ });
  await expect(drawer.getByText(/^Screening papers waiting on you/)).toHaveCount(0);
  await drawer.getByRole("radio", { name: /^For\b/ }).check();
  await drawer.getByRole("button", { name: "Cast vote" }).click();

  await expect(drawer.getByRole("button", { name: "Change your vote" })).toBeVisible();
  await expect(page).toHaveURL(/\/topics\/t1\/topic-papers\?paper=p1$/);
  await drawer.getByRole("button", { name: "Change your vote" }).click();
  await expect(drawer.getByRole("button", { name: "Cast vote" })).toBeVisible();
});

test("the screening and the queue read at the phone's width", async ({ context, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const held = { votes: [] as VoteSigned[] };
  await registerPasskey(context, page);
  await answerTopic(page, held);
  await signUp(page);

  await page.goto("/topics/t1/topic-papers/p1?screen=queue");
  const region = page.getByRole("region", { name: "Screening" });
  await expect(region.getByRole("button", { name: "Cast vote" })).toBeVisible();
  await expect(page.getByText("Smith found that sleep helps memory.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  // Screening sits above the files, so the form is not buried under the reader.
  const screening = (await region.boundingBox())!;
  const abstract = (await page.getByText("Smith found that sleep helps memory.").boundingBox())!;
  expect(screening.y).toBeGreaterThan(abstract.y);
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
