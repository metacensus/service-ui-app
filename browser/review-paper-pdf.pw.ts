import { apiPrefix as api, type Paper, type PublicationFile } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { methodology, question } from "../src/features/analysis/model/fixtures";
import { axe, expect, test } from "./app";
import { pdfSaying } from "./pdf";

test.use({ signedIn: true });

const pdf = pdfSaying("Clopidogrel response by genotype.");
const sha256 = createHash("sha256").update(pdf).digest("hex");

const paper: Paper = {
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1", publicationId: "pub1", authorId: "u1",
  publication: {
    id: "pub1",
    recorded: "2026-01-01T00:00:00Z",
    identifiers: [],
    title: "Clopidogrel and CYP2C19",
    journal: "",
    published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
    abstract: "",
    authors: [{ family: "Smith", given: "Ada", literal: "", orcid: "" }],
  },
};

const file = (id: string, more: Partial<PublicationFile> = {}): PublicationFile => ({
  id,
  recorded: "2026-01-02T00:00:00Z",
  authorId: "u1",
  publicationVersionId: "v1",
  sha256,
  name: `${id}.pdf`,
  ...more,
});

/** The walk's question, its methodology, no answers or grades yet, the paper, and its publication's `files`. */
async function answerWalk(page: Page, files: PublicationFile[]) {
  const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
  await page.route(`**${api}/topic/t1/question/q1`, (route) =>
    route.fulfill(
      json({ ...question, id: "q1", paperIds: ["p1"], methodologyId: "m1", topicId: "t1", category: "", holders: [] }),
    ),
  );
  await page.route(`**${api}/methodology/m1`, (route) => route.fulfill(json({ ...methodology, id: "m1" })));
  await page.route(`**${api}/topic/t1/question/q1/answer*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/question/q1/grade*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper/p1`, (route) => route.fulfill(json(paper)));
  await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: files })));
  await page.route(`**${api}/publication/pub1/file/*`, (route) =>
    route.fulfill({ contentType: "application/pdf", body: pdf }),
  );
}

const walk = "/topics/t1/topic-analysis/questions/q1/papers/p1";

test("the walk's PDF pane opens the publication's first file, with the session's token", async ({ page }) => {
  await answerWalk(page, [file("f1"), file("f2")]);
  const fetched = page.waitForRequest(`**${api}/publication/pub1/file/f1`);
  await page.goto(walk);

  await expect(page.getByText("Clopidogrel and CYP2C19", { exact: true })).toBeVisible();
  expect((await fetched).headers().authorization).toBe("Bearer t");
  await expect(page.getByRole("region", { name: "Page 1" })).toBeVisible();
  await expect(page.getByText("This paper’s PDF is not served yet.")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("the walk's PDF pane says the PDF is not served while the publication lists no file", async ({ page }) => {
  await answerWalk(page, []);
  await page.goto(walk);

  await expect(page.getByText("Clopidogrel and CYP2C19", { exact: true })).toBeVisible();
  await expect(page.getByText("This paper’s PDF is not served yet.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("when the publication's file list fails", () => {
  test.use({ tolerated: [`${api}/publication/pub1/file`] });

  test("the walk's PDF pane says the files could not be loaded", async ({ page }) => {
    await answerWalk(page, []);
    await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill({ status: 403, body: "forbidden" }));
    await page.goto(walk);

    await expect(page.getByText("Clopidogrel and CYP2C19", { exact: true })).toBeVisible();
    await expect(page.getByText("The paper’s files could not be loaded.")).toBeVisible();
    await expect(page.getByText("This paper’s PDF is not served yet.")).toHaveCount(0);
  });
});
