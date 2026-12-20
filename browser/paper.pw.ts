import {
  apiPrefix as api,
  Identifier_Scheme,
  PublicationVersion_Stage as Stage,
  type PaperSigned,
  type Publication,
  type PublicationFileSigned,
  type PublicationVersion,
} from "@metacensus/library-api";
import type { BrowserContext, Page, Route } from "@playwright/test";
import { createHash } from "node:crypto";
import { axe, expect, holdDevice, registerPasskey, signUp, tagged, test } from "./app";
import { pdfSaying } from "./pdf";

test.use({
  signedIn: true,
  // Files read by their local upload time; UTC holds the names below.
  timezoneId: "UTC",
  tolerated: [
    `${api}/topic/t1/paper/missing`,
    `${api}/topic/t1/paper/broken`,
    `${api}/publication/pub3/file`,
    `${api}/publication/pub1/version`,
  ],
});

const publication: Publication = {
  id: "pub1",
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [
    { scheme: Identifier_Scheme.Pmid, value: "12345" },
    { scheme: Identifier_Scheme.Doi, value: "10.1000/xyz" },
    { scheme: Identifier_Scheme.Pmcid, value: "PMC987654" },
    { scheme: Identifier_Scheme.Unspecified, value: "unlabelled-value" },
  ],
  title: "Sleep and memory",
  journal: "Journal of Sleep",
  published: "2021 Mar 4",
  abstract: "Sleep helps memory.",
  authors: [
    { family: "Smith", given: "Jane", literal: "", orcid: "" },
    { family: "", given: "", literal: "Sleep Study Group", orcid: "" },
  ],
};

const paper: PaperSigned = {
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  content: { topicId: "t1", publicationId: "pub1" },
  publication,
};

const pdf = pdfSaying("Sleep helps memory.");
const sha256 = createHash("sha256").update(pdf).digest("hex");

const record: PublicationVersion = {
  id: "v1",
  publicationId: "pub1",
  stage: Stage.VersionOfRecord,
  identifiers: [],
  published: "2021 Mar 4",
};
const preprint: PublicationVersion = {
  id: "v2",
  publicationId: "pub1",
  stage: Stage.AuthorsOriginal,
  identifiers: [{ scheme: Identifier_Scheme.Arxiv, value: "2101.00001v2" }],
  published: "2020 Dec 1",
};
const file: PublicationFileSigned = {
  id: "f1",
  recorded: "2026-01-02T00:00:00Z",
  authorId: "u1",
  content: { publicationVersionId: "v1", sha256, name: "Smith 2021.pdf" },
};

/** The publication's versions and files, which the page reads beside it, and the bytes each file serves. */
async function answerFiles(
  page: Page,
  publicationId: string,
  held: { versions: PublicationVersion[]; files: PublicationFileSigned[] },
) {
  const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
  await page.route(`**${api}/publication/${publicationId}/version`, (route) =>
    route.fulfill(json({ items: held.versions }))
  );
  await page.route(`**${api}/publication/${publicationId}/file`, (route) =>
    route.fulfill(json({ items: held.files }))
  );
  await page.route(`**${api}/publication/${publicationId}/file/*`, (route) =>
    route.fulfill({ contentType: "application/pdf", body: pdf })
  );
}

/** The topic's members; the caller is `u1`. */
async function answerMembers(page: Page, members: { id: string }[] = [{ id: "u1" }]) {
  const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: members })));
  await page.route(`**${api}/user`, (route) =>
    route.fulfill(
      json({
        items: [...new Set(["u1", ...members.map(({ id }) => id)])].map((id) => ({
          id,
          recorded: "2026-01-01T00:00:00Z",
          content: { name: "Test User" },
        })),
      })
    )
  );
  await page.route(`**${api}/user/*`, (route) => {
    const id = route.request().url().split("/").pop()!;
    return route.fulfill(json({ id, recorded: "2026-01-01T00:00:00Z", content: { name: "Test User" } }));
  });
}

const answerPaper = async (page: Page) => {
  await page.route(`**${api}/topic/t1/paper/p1`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(paper) })
  );
};

test.beforeEach(async ({ page }) => {
  await answerMembers(page);
  await answerFiles(page, "pub1", { versions: [record, preprint], files: [file] });
});

test("the paper page shows its publication", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper/p1`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(paper) })
  );
  await page.goto("/topics/t1/topic-papers/p1");
  await expect(page.getByRole("heading", { name: "Sleep and memory" })).toBeVisible();
  await expect(page.getByText("Journal of Sleep · 2021 Mar 4")).toBeVisible();
  await expect(page.getByText("Jane Smith, Sleep Study Group")).toBeVisible();
  await expect(page.getByText("PMID 12345 · DOI 10.1000/xyz · PMCID PMC987654 · unlabelled-value")).toBeVisible();
  await expect(page.getByText("Sleep helps memory.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a missing paper says so", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper/missing`, (route) =>
    route.fulfill({ status: 404, contentType: "text/plain", body: "not found" })
  );
  await page.goto("/topics/t1/topic-papers/missing");
  await expect(page.getByText("This topic has no such paper.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a failed paper read offers a retry", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper/broken`, (route) =>
    route.fulfill({ status: 500, contentType: "text/plain", body: "boom" })
  );
  await page.goto("/topics/t1/topic-papers/broken");
  await expect(page.getByText("The paper could not be loaded.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a paper answered without its publication reads as a missing paper", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper/p2`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...paper, id: "p2", publication: undefined }),
    })
  );
  await page.goto("/topics/t1/topic-papers/p2");
  await expect(page.getByText("This topic has no such paper.")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

const card = (page: Page, title: string) =>
  page.getByRole("article").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

test("the paper page lists its versions, and opens a file in the reader with the session's token", async ({
  page,
}) => {
  await answerPaper(page);
  const fetched = page.waitForRequest(`**${api}/publication/pub1/file/f1`);
  await page.goto("/topics/t1/topic-papers/p1");

  const ofRecord = card(page, "Version of record");
  await expect(ofRecord.getByText("Published 2021 Mar 4")).toBeVisible();
  const original = card(page, "Author's original");
  await expect(original.getByText("arXiv 2101.00001v2")).toBeVisible();
  await expect(original.getByText("No file of this version yet.")).toBeVisible();

  await ofRecord.getByRole("button", { name: `Smith 2021.pdf · ${tagged("u1", "Test User")} · Jan 2, 2026, 12:00 AM` }).click();
  expect((await fetched).headers().authorization).toBe("Bearer t");
  await expect(page.getByRole("region", { name: "Page 1" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Find in this paper" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("at 375 px a long file label wraps inside its version", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await answerPaper(page);
  const name = "smith_2021_sleep_and_memory_accepted_manuscript_supplementary_material.pdf";
  await answerFiles(page, "pub1", {
    versions: [record, preprint],
    files: [{ ...file, content: { publicationVersionId: "v1", sha256, name } }],
  });
  await page.goto("/topics/t1/topic-papers/p1");
  const label = card(page, "Version of record").getByRole("button", { name: new RegExp(name) });
  await expect(label).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("a publication whose file routes answer unavailable says files are not available yet", async ({ page }) => {
  await page.route(`**${api}/topic/t1/paper/p3`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ...paper,
        id: "p3",
        content: { topicId: "t1", publicationId: "pub3" },
        publication: { ...publication, id: "pub3" },
      }),
    })
  );
  await page.route(`**${api}/publication/pub3/version`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [{ ...record, publicationId: "pub3" }] }) })
  );
  await page.route(`**${api}/publication/pub3/file`, (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "no file store", code: "unavailable" }) })
  );
  await page.goto("/topics/t1/topic-papers/p3");

  await expect(page.getByText("Files are not available yet.")).toBeVisible();
  await expect(card(page, "Version of record")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Upload a file" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Smith 2021\.pdf/ })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a caller who is not a member is offered no upload", async ({ page }) => {
  await answerMembers(page, [{ id: "u2" }]);
  await answerPaper(page);
  await page.goto("/topics/t1/topic-papers/p1");

  await expect(card(page, "Version of record").getByRole("button", { name: `Smith 2021.pdf · ${tagged("u1", "Test User")} · Jan 2, 2026, 12:00 AM` })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Upload a file" })).toHaveCount(0);
});

test.describe("uploading", () => {
  test.use({ signedIn: false });

  test("a PDF is uploaded, signed, as a file of a version named by stage and date", async ({
    context,
    page,
  }) => {
    await registerPasskey(context, page);
    await answerPaper(page);
    const accepted: PublicationVersion = {
      id: "v3",
      publicationId: "pub1",
      stage: Stage.AcceptedManuscript,
      identifiers: [],
      published: "2021 Jan",
    };
    const held = { versions: [record], files: [] as PublicationFileSigned[] };
    await answerFiles(page, "pub1", held);
    const named: unknown[] = [];
    await page.route(`**${api}/publication/pub1/version`, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      named.push(route.request().postDataJSON());
      held.versions = [record, accepted];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(accepted) });
    });
    const posted: { content: unknown; bytes: string; userSignature?: unknown }[] = [];
    await page.route(`**${api}/publication-version/v3/file`, (route) => {
      const body = route.request().postDataJSON();
      posted.push(body);
      const created: PublicationFileSigned = {
        id: "f2",
        recorded: "2026-01-05T00:00:00Z",
        authorId: "u1",
        content: body.content,
      };
      held.files = [created];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(created) });
    });

    await signUp(page);
    await page.goto("/topics/t1/topic-papers/p1");

    const form = page.getByRole("form", { name: "Upload a file" });
    await form.getByLabel("PDF").setInputFiles({ name: "sleep.pdf", mimeType: "application/pdf", buffer: pdf });
    await form.getByLabel("Version").selectOption("Another version");
    await form.getByRole("radio", { name: "Accepted manuscript" }).check();
    await form.getByLabel("Published").fill("2021 Jan");
    expect((await axe(page).analyze()).violations).toEqual([]);
    await form.getByRole("button", { name: "Upload" }).click();

    await expect(
      card(page, "Accepted manuscript").getByRole("button", { name: `sleep.pdf · ${tagged("u1", "Test User")} · Jan 5, 2026, 12:00 AM` })
    ).toBeVisible();
    await expect(form.getByLabel("Version")).toHaveValue("v1");
    expect(named).toEqual([{ publicationId: "pub1", stage: "AcceptedManuscript", identifiers: [], published: "2021 Jan" }]);
    expect(posted).toHaveLength(1);
    expect(posted[0].content).toEqual({ publicationVersionId: "v3", sha256, name: "sleep.pdf" });
    expect(Buffer.from(posted[0].bytes, "base64").equals(pdf)).toBe(true);
    expect(posted[0].userSignature).toBeTruthy();
  });

  /** The paper's page with a file chosen for a version the upload names first, whose naming `version` answers. */
  async function chooseNewVersion(
    context: BrowserContext,
    page: Page,
    version: (route: Route) => Promise<void>
  ) {
    await registerPasskey(context, page, { firstPress: true });
    await answerPaper(page);
    await answerFiles(page, "pub1", { versions: [record], files: [] });
    await page.route(`**${api}/publication/pub1/version`, (route) =>
      route.request().method() === "POST" ? version(route) : route.fallback()
    );
    await signUp(page);
    const device = await holdDevice(page);
    await page.goto("/topics/t1/topic-papers/p1");
    const form = page.getByRole("form", { name: "Upload a file" });
    await form.getByLabel("PDF").setInputFiles({ name: "sleep.pdf", mimeType: "application/pdf", buffer: pdf });
    await form.getByLabel("Version").selectOption("Another version");
    await form.getByRole("radio", { name: "Accepted manuscript" }).check();
    await form.getByLabel("Published").fill("2021 Jan");
    return { form, device };
  }

  test("an upload whose version call is slow still opens the explanation first, and says it is preparing", async ({
    context,
    page,
  }) => {
    const { form, device } = await chooseNewVersion(context, page, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ id: "v3", publicationId: "pub1", stage: Stage.AcceptedManuscript, identifiers: [], published: "2021 Jan" }),
      });
    });

    await form.getByRole("button", { name: "Upload" }).click();

    await expect(form.getByText("Preparing the file…")).toBeVisible();
    await expect(form.getByText(/^Signed\./)).toHaveCount(0);
    await expect(page.getByRole("alertdialog", { name: "Your signature" })).toBeVisible({ timeout: 10_000 });
    expect(await device.gets()).toBe(0);
  });

  test("an upload whose version cannot be named says no signature was made", async ({ context, page }) => {
    const { form, device } = await chooseNewVersion(context, page, (route) =>
      route.fulfill({ status: 404, contentType: "text/plain", body: "gone" })
    );

    await form.getByRole("button", { name: "Upload" }).click();

    await expect(form.getByRole("alert")).toHaveText(
      "The file was not saved. The file is kept. This publication is no longer there."
    );
    expect(await device.gets()).toBe(0);
  });
});
