import { apiPrefix as api, type Answer, type Grade, type Paper, type Publication, type Question } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { methodology } from "../src/features/analysis/model/fixtures";
import { axe, expect, test } from "./app";

test.use({ signedIn: true });

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const at = (path: string) => new RegExp(`${api}/topic/t1/${path}(\\?.*)?$`);
const done = "2026-01-02T00:00:00Z";

type Doubles = { questions: Question[]; answers: Answer[]; grades: Grade[]; posts: string[] };

const hold = (questionId: string, userId: string, submitted?: string) => ({ topicId: "t1", questionId, userId, held: true, submitted });
const question = (id: string, text: string, holders: Question["holders"]): Question => ({
  id,
  topicId: "t1",
  methodologyId: "mthd:1",
  text,
  category: "Alpha",
  paperIds: ["p1", "p2"],
  holders,
});
const answer = (questionId: string, paperId: string, criterionId: string, value: string, reason = ""): Answer => ({
  topicId: "t1",
  questionId,
  paperId,
  criterionId,
  userId: "u1",
  value,
  reason,
  anchors: [],
});

/** The topic's evidence questions, answers and grades, held in memory so a write changes what the next read returns. */
async function serve(page: Page, doubles: Partial<Doubles> = {}): Promise<Doubles> {
  const state: Doubles = {
    questions: [
      question("q1", "Is the first measure stated?", [hold("q1", "u1"), hold("q1", "u2")]),
      question("q2", "Is the second measure stated?", [hold("q2", "u1")]),
      question("q3", "Is the third measure stated?", []),
    ],
    answers: [],
    grades: [],
    posts: [],
    ...doubles,
  };
  page.on("requestfailed", (r) => console.log("FAILED", r.url()));
  await page.route(`**${api}/topic/t1/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/methodology/*`, (route) => route.fulfill(json({ ...methodology, id: "mthd:1" })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
  await page.route(at("member"), (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(at("question"), (route) => route.fulfill(json({ items: state.questions })));
  await page.route(at("question/([^/]+)"), (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill(json(state.questions.find((q) => q.id === id)));
  });
  await page.route(at("question/([^/]+)/hold"), (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2)!;
    state.questions.find((q) => q.id === id)!.holders.push(hold(id, "u1"));
    return route.fulfill(json({}));
  });
  await page.route(at("question/([^/]+)/answer"), (route) => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split("/").at(-2)!;
    if (request.method() === "POST") {
      state.posts.push(request.postData() ?? "");
      const saved = { ...answer(id, "", "", ""), ...request.postDataJSON() };
      state.answers = [...state.answers.filter((a) => a.paperId !== saved.paperId || a.criterionId !== saved.criterionId), saved];
      return route.fulfill(json(saved));
    }
    return route.fulfill(json({ items: state.answers.filter((a) => a.questionId === id) }));
  });
  await page.route(at("question/([^/]+)/grade"), (route) => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split("/").at(-2)!;
    if (request.method() === "POST") {
      const sent = request.postDataJSON();
      const saved: Grade = { topicId: "t1", questionId: id, userId: "u1", grade: sent.grade, reason: sent.reason, submitted: sent.submit ? done : undefined };
      state.grades = [...state.grades.filter((g) => g.userId !== "u1"), saved];
      if (sent.submit) state.questions.find((q) => q.id === id)!.holders.find((h) => h.userId === "u1")!.submitted = done;
      return route.fulfill(json(saved));
    }
    const only = new URL(request.url()).searchParams.get("userId");
    return route.fulfill(json({ items: state.grades.filter((g) => g.questionId === id && (!only || g.userId === only)) }));
  });
  return state;
}

const publication = (id: string, year: string, family: string): Publication => ({
  id,
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [],
  title: `A trial of ${family}`,
  journal: "Journal of Sleep",
  published: { year, month: "", day: "", season: "", medlineDate: "" },
  abstract: "",
  authors: [{ family, given: "", literal: "", orcid: "" }],
});

const papers: Paper[] = [
  { id: "p1", recorded: "2026-01-01T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: publication("pub1", "2021", "Smith") },
  { id: "p2", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub2", authorId: "u1", publication: publication("pub2", "2022", "Jones") },
];

/** The topic's two papers, named "2021 Smith" and "2022 Jones", with no PDF; registered after `serve`, so these routes win. */
async function servePapers(page: Page) {
  await page.route(at("paper"), (route) => route.fulfill(json({ items: papers })));
  await page.route(at("paper/(p1|p2)"), (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill(json(papers.find((p) => p.id === id)));
  });
  await page.route(`**${api}/publication/*/file`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/publication/*`, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill(json(papers.find((p) => p.publicationId === id)?.publication));
  });
}

/** Every criterion answered on both papers of q1, but for p2's sample size. */
const partly = () =>
  ["p1", "p2"].flatMap((paperId) => [
    ...(paperId === "p1" ? [answer("q1", paperId, "crit:size", "high")] : []),
    answer("q1", paperId, "crit:bias", "low"),
    answer("q1", paperId, "crit:own", "yes", "Table 2."),
  ]);

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test("at 375px a rail of many papers scrolls within itself and keeps the current paper in view", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const many: Paper[] = Array.from({ length: 14 }, (_, i) => ({
    id: `p${i + 1}`,
    recorded: "2026-01-01T00:00:00Z",
    topicId: "t1",
    publicationId: `pub${i + 1}`,
    authorId: "u1",
    publication: publication(`pub${i + 1}`, String(2000 + i), `Author${i + 1}`),
  }));
  await serve(page, {
    questions: [{ ...question("q1", "Is the first measure stated?", [hold("q1", "u1")]), paperIds: many.map((paper) => paper.id) }],
  });
  await servePapers(page);
  await page.route(at("paper"), (route) => route.fulfill(json({ items: many })));
  await page.route(at("paper/p[0-9]+"), (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill(json(many.find((paper) => paper.id === id)));
  });
  await page.route(`**${api}/publication/*`, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill(json(many.find((paper) => paper.publicationId === id)?.publication));
  });
  await page.goto("/topics/t1/topic-analysis/questions/q1/papers/p14");
  const rail = page.getByRole("navigation", { name: "Papers of this question" });
  // The papers that do not fit go into the rail's More menu; the current one stays in the bar.
  await expect(rail.locator("a")).toHaveCount(14);
  await expect(rail.getByRole("link", { name: "2013 Author14" })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "2013 Author14" })).toBeVisible();
  expect(await overflow(page)).toBe(false);
  await rail.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "2001 Author2" }).click();
  await expect(page).toHaveURL(/\/papers\/p2$/);
  await expect(page.getByText("0 of 14 papers done")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

for (const width of [375, 1280]) {
  test(`at ${width}px the overall step leads with the answers table, then the question's criteria, then the grade`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page, {
      answers: partly(),
    });
    await servePapers(page);
    await page.goto("/topics/t1/topic-analysis/questions/q1/answer");
    const table = page.getByRole("grid", { name: "Your answers, paper by paper" });
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Sample size" })).toBeVisible();
    const box = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.y;
    expect(await box(table)).toBeLessThan(await box(page.getByRole("heading", { name: "Across the papers" })));
    expect(await box(page.getByRole("heading", { name: "Across the papers" }))).toBeLessThan(await box(page.getByRole("heading", { name: "From all its papers" })));
    expect(await overflow(page)).toBe(false);
    expect((await axe(page).analyze()).violations).toEqual([]);

    // The open cell is marked, and leads to its criterion on its paper.
    const open = table.getByRole("link", { name: "Open" });
    await expect(open).toHaveCount(1);
    await open.scrollIntoViewIfNeeded();
    await open.click();
    await expect(page).toHaveURL(/\/papers\/p2\?criterion=crit%3Asize|\/papers\/p2\?criterion=crit:size/);
    // The paper's one form brings that criterion into view, its first choice focused.
    await expect(page.getByRole("group", { name: /^Sample size adequate/ }).getByRole("radio").first()).toBeFocused();
  });

  test(`at ${width}px a holder answers two papers of one question through the rail`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await serve(page);
    await servePapers(page);
    await page.goto("/topics/t1/topic-analysis/questions/q1");
    await expect(page).toHaveURL(/\/papers\/p1$/);
    const rail = page.getByRole("navigation", { name: "Papers of this question" });
    await expect(rail.getByRole("link")).toHaveCount(2);
    await expect(rail.getByRole("link", { name: "2021 Smith" })).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("link", { name: "2022 Jones" })).toBeVisible();
    await expect(page.getByText("0 of 2 papers done")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next paper: 2022 Jones" })).toBeDisabled();
    await expect(page.getByText("Still to give: Changed response, the reason for Changed response.")).toBeVisible();

    const answerPaper = async () => {
      await page.getByRole("group", { name: /^Does the paper report a changed response/ }).getByRole("radio", { name: "Yes" }).check();
      await page.getByLabel("Reason for Changed response").fill("Table 2.");
      await page.getByLabel("Reason for Changed response").blur();
    };
    await answerPaper();
    await expect(rail.getByRole("link", { name: "✓ 2021 Smith · done" })).toBeVisible();
    await expect(page.getByText("1 of 2 papers done")).toBeVisible();
    expect(await overflow(page)).toBe(false);
    expect((await axe(page).analyze()).violations).toEqual([]);

    // The submit opens the next paper not done.
    await page.getByRole("button", { name: "Next paper: 2022 Jones" }).click();
    await expect(page).toHaveURL(/\/papers\/p2$/);
    await expect(rail.getByRole("link", { name: "2022 Jones" })).toHaveAttribute("aria-current", "page");

    // Choosing a paper in the rail opens its form, with its answers.
    await rail.getByRole("link", { name: "✓ 2021 Smith · done" }).click();
    await expect(page).toHaveURL(/\/papers\/p1$/);
    await expect(page.getByRole("group", { name: /^Does the paper report a changed response/ }).getByRole("radio", { name: "Yes" })).toBeChecked();
    await rail.getByRole("link", { name: "2022 Jones" }).click();
    await expect(page).toHaveURL(/\/papers\/p2$/);

    await answerPaper();
    await expect(page.getByText("2 of 2 papers done")).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Answer the question overall" }).click();
    await expect(page).toHaveURL(/\/answer$/);
    await expect
      .poll(() => state.answers.filter((a) => a.criterionId === "crit:own" && a.reason === "Table 2.").map((a) => a.paperId).sort())
      .toEqual(["p1", "p2"]);
  });
}

test("a submit ends on the next question, and on who is yet to submit", async ({ page }) => {
  await serve(page, { answers: [...partly(), answer("q1", "p2", "crit:size", "high"), answer("q1", "", "crit:consistent", "yes")] });
  await page.goto("/topics/t1/topic-analysis/questions/q1/answer");
  await page.getByRole("radio", { name: /Strong/ }).check();
  await page.getByLabel("Reason for Evidence level").fill("Three trials agree.");
  await page.getByLabel("Reason for Evidence level").blur();
  await page.getByRole("button", { name: "Submit your review" }).click();
  await expect(page.getByRole("heading", { name: "What comes next" })).toBeVisible();
  await expect(page.getByText("Next in your queue:")).toBeVisible();
  await expect(page.getByRole("link", { name: "Is the second measure stated?" })).toHaveAttribute("href", /questions\/q2$/);
  await expect(page.getByText("Waiting on 1 holder.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Propose a guideline statement/ })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("once every holder has submitted, the end shows their grades and opens Propose with the question chosen", async ({ page }) => {
  const mine = { topicId: "t1", questionId: "q1", userId: "u1", grade: "strong", reason: "Three trials agree.", submitted: done };
  await serve(page, {
    questions: [question("q1", "Is the first measure stated?", [hold("q1", "u1", done), hold("q1", "u2", done)])],
    answers: [...partly(), answer("q1", "p2", "crit:size", "high"), answer("q1", "", "crit:consistent", "yes")],
    grades: [mine, { ...mine, userId: "u2", grade: "weak", reason: "One trial." }],
  });
  await page.goto("/topics/t1/topic-analysis/questions/q1/answer");
  await expect(page.getByText("Your queue is clear.")).toBeVisible();
  await expect(page.getByText("Waiting on")).toHaveCount(0);
  await expect(page.getByText("— Three trials agree.")).toBeVisible();
  await expect(page.getByText("— One trial.")).toBeVisible();
  await page.getByRole("link", { name: "Propose a guideline statement from this question" }).click();
  await expect(page).toHaveURL(/topic-analysis\?propose=q1/);
  await expect(page.getByRole("checkbox", { name: "Is the first measure stated?" })).toBeChecked();
});

for (const width of [375, 1280])
  test(`at ${width}px a question the member does not hold opens on its cover, and Claim leads into the walk`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    await page.goto("/topics/t1/topic-analysis/questions/q3");
    await expect(page.getByRole("heading", { name: "Is the third measure stated?" })).toBeVisible();
    await expect(page.getByText("Papers:", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("No one holds it.")).toBeVisible();
    await expect(page.getByText("Evidence review asks 3 criteria on each of 2 papers: 6 answers.")).toBeVisible();
    expect(await overflow(page)).toBe(false);
    expect((await axe(page).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Claim" }).click();
    await expect(page).toHaveURL(/\/questions\/q3\/papers\/p1/);
  });

test("a holder passes straight through the cover, and one who submitted lands on the end", async ({ page }) => {
  await serve(page, {
    questions: [
      question("q1", "Is the first measure stated?", [hold("q1", "u1")]),
      question("q2", "Is the second measure stated?", [hold("q2", "u1", done)]),
    ],
    grades: [{ topicId: "t1", questionId: "q2", userId: "u1", grade: "weak", reason: "", submitted: done }],
  });
  await page.goto("/topics/t1/topic-analysis/questions/q1");
  await expect(page).toHaveURL(/\/questions\/q1\/papers\/p1/);
  await page.goto("/topics/t1/topic-analysis/questions/q2");
  await expect(page).toHaveURL(/\/questions\/q2\/answer/);
});

for (const width of [375, 1280])
  test(`at ${width}px My queue leads Analysis with each question's progress, Continue, and Leave behind a menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page, { answers: partly().filter((a) => a.paperId === "p1" || a.criterionId !== "crit:own") });
    await page.goto("/topics/t1/topic-analysis");
    const queue = page.getByRole("region", { name: "My queue" });
    await expect(queue).toBeVisible();
    const headings = await page.locator("article h2").allTextContents();
    expect(headings).toEqual(["Scientific question", "My queue", "All questions", "What the papers found", "Guideline statements"]);
    const first = queue.getByRole("listitem").first();
    await expect(first).toContainText("1 of 2 papers");
    await expect(queue.getByRole("link", { name: "Continue: Is the first measure stated?" })).toBeVisible();
    await expect(queue.getByText("Leave")).toHaveCount(0);
    await first.getByRole("button", { name: /^More for/ }).click();
    await expect(page.getByRole("menuitem", { name: "Leave" })).toBeVisible();
    await page.keyboard.press("Escape");
    // The menu fades out; axe reads it mid-fade otherwise.
    await expect(page.locator(".mc-popover")).toHaveCount(0);
    expect(await overflow(page)).toBe(false);
    expect((await axe(page).analyze()).violations).toEqual([]);
    await queue.getByRole("link", { name: "Continue: Is the first measure stated?" }).click();
    await expect(page).toHaveURL(/\/questions\/q1\/papers\/p2/);
  });

test("with no questions, Analysis shows the question and one next step", async ({ page }) => {
  await serve(page, { questions: [] });
  await page.goto("/topics/t1/topic-analysis");
  await expect(page.locator("article h2")).toHaveText(["Scientific question", "Evidence questions"]);
  await expect(page.getByText("No evidence questions yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Review" })).toHaveAttribute("href", "/topics/t1/topic-review");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a reason saves after a pause in typing, with no blur", async ({ page }) => {
  await serve(page, { answers: partly() });
  await servePapers(page);
  await page.goto("/topics/t1/topic-analysis/questions/q1/papers/p1?criterion=crit:own");
  const reason = page.getByLabel("Reason for Changed response");
  await reason.pressSequentially("Table 3");
  await page.waitForRequest((request) => request.method() === "POST" && (request.postData() ?? "").includes("Table 3"), { timeout: 5000 });
  await expect(reason).toBeFocused();
});
