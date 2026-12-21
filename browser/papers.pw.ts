import {
  apiPrefix as api,
  Identifier_Scheme,
  PublicationVersion_Stage as Stage,
  type Paper,
  Prop_Type,
  type PropSigned,
  type Publication,
  type PublicationFile,
  type PublicationVersion,
  type VoteSigned,
} from "@metacensus/library-api";
import type { BrowserContext, Page, Route } from "@playwright/test";
import { passkeyReasons } from "../src/lib/passkey";
import { axe, expect, holdDevice, registerPasskey, settled, signUp, test } from "./app";

test.use({ tolerated: [`${api}/publication-version/v1/file`, `${api}/topic/t1/prop`, `${api}/publication/pub1/version`] });

const publication: Publication = {
  id: "pub1",
  recorded: "2026-01-01T00:00:00Z",
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: "12345" }],
  title: "Sleep and memory",
  journal: "Journal of Sleep",
  published: { year: "2021", month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract: "Sleep helps memory.",
  authors: [{ family: "Smith", given: "Ada", literal: "", orcid: "" }],
};

const version: PublicationVersion = {
  id: "v1",
  publicationId: "pub1",
  stage: Stage.VersionOfRecord,
  identifiers: [],
  published: "2021 Mar 4",
};

const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

/** The signed-in user, u1, a member of t1: only a member adds and screens papers. */
async function asMember(page: Page) {
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
}

/** The papers page's reads and Add paper's lookup, answered; each write is logged in `writes`. */
async function answerPapers(page: Page, fileStatus: () => number) {
  const writes: string[] = [];
  await asMember(page);
  // The list's Screening column reads the topic's screening props and votes.
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) => {
    if (route.request().method() !== "POST") return route.fulfill(json({ items: [] }));
    writes.push("paper");
    const paper: Paper = {
      id: "p1",
      recorded: "2026-01-02T00:00:00Z",
      authorId: "u1",
      ...route.request().postDataJSON(),
    };
    return route.fulfill(json(paper));
  });
  await page.route(`**${api}/publication`, (route) => route.fulfill(json(publication)));
  await page.route(`**${api}/publication/pub1/version`, (route) => {
    writes.push("version");
    return route.fulfill(json(version));
  });
  await page.route(`**${api}/publication-version/v1/file`, (route) => {
    writes.push("file");
    const status = fileStatus();
    if (status !== 200) return route.fulfill({ status, contentType: "text/plain", body: "failed" });
    const file: PublicationFile = {
      id: "f1",
      recorded: "2026-01-02T00:00:00Z",
      authorId: "u1",
      sha256: "ab".repeat(32),
      ...route.request().postDataJSON(),
    };
    return route.fulfill(json(file));
  });
  return writes;
}

const lookUp = async (page: Page) => {
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: "Add paper" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("DOI or PMID").fill("12345");
  await dialog.getByRole("button", { name: "Look up" }).click();
  await expect(dialog.getByText("Sleep helps memory.")).toBeVisible();
  return dialog;
};

test.describe("signed in", () => {
  test.use({ signedIn: true });

  test("a wide papers table leaves both actions and Columns on the phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await answerPapers(page, () => 200);
    const paper: Paper = {
      id: "p1",
      recorded: "2026-01-02T00:00:00Z",
      topicId: "t1", publicationId: "pub1", authorId: "u1",
      publication: { ...publication, title: "Sleep and memory across the lifespan ".repeat(4) },
    };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    await page.goto("/topics/t1/topic-papers");
    await expect(page.getByRole("link", { name: /2021\sSmith/ })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const name of ["Import from PubMed", "Add paper", "Columns"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    const screen = page.getByRole("button", { name: /^Screen 2021\sSmith/ });
    await screen.scrollIntoViewIfNeeded();
    await expect(screen).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });

  test("inside the Screen drawer a keyless Propose gives its reason, and the key strip is hidden", async ({ page }) => {
    await answerPapers(page, () => 200);
    const paper: Paper = {
      id: "p1",
      recorded: "2026-01-02T00:00:00Z",
      topicId: "t1", publicationId: "pub1", authorId: "u1",
      publication,
    };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    await page.goto("/topics/t1/topic-papers");
    await expect(page.locator("[data-key-strip]")).toBeVisible();
    await page.getByRole("button", { name: /^Screen 2021\sSmith$/ }).click();
    const drawer = page.getByRole("dialog", { name: /^Screen 2021\sSmith$/ });
    await expect(drawer.getByRole("button", { name: "Propose", exact: true })).toHaveAccessibleDescription(passkeyReasons.unset);
    await expect(page.locator("[data-key-strip]")).toBeHidden();
  });

  test("two dropped PDFs are refused before anything is signed", async ({ page }) => {
    const writes = await answerPapers(page, () => 200);
    const dialog = await lookUp(page);
    const box = (await dialog.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(Math.abs(box.x * 2 + box.width - viewport.width)).toBeLessThan(2);
    expect(Math.abs(box.y * 2 + box.height - viewport.height)).toBeLessThan(2);

    const dropped = await page.evaluateHandle(() => {
      const transfer = new DataTransfer();
      for (const name of ["a.pdf", "b.pdf"])
        transfer.items.add(new File(["%PDF-1.4"], name, { type: "application/pdf" }));
      return transfer;
    });
    await dialog.getByLabel("PDF").dispatchEvent("drop", { dataTransfer: dropped });

    await expect(dialog.getByText("One file is accepted. Choose a single PDF.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Add to topic" })).toBeDisabled();
    expect(writes).toEqual([]);
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});

test("a paper is added, then its PDF uploaded, and a failed upload is offered again, with no prompt for a passkey", async ({
  context,
  page,
}) => {
  await registerPasskey(context, page);
  let fileStatus = 500;
  const writes = await answerPapers(page, () => fileStatus);
  const multipart: string[] = [];
  page.on("request", (request) => {
    if (/multipart/i.test(request.headers()["content-type"] ?? "") || /presign/i.test(request.url()))
      multipart.push(request.url());
  });

  await signUp(page);
  const device = await holdDevice(page);

  const dialog = await lookUp(page);
  await dialog.getByLabel("PDF").setInputFiles(pdf("sleep.pdf"));
  await expect(dialog.getByLabel("Version")).toHaveValue(Stage.VersionOfRecord);
  await dialog.getByRole("button", { name: "Add to topic" }).click();

  await expect(dialog.getByText("The paper was added. Its PDF was not saved.", { exact: false })).toBeVisible();
  expect(writes).toEqual(["paper", "version", "file"]);

  fileStatus = 200;
  await dialog.getByRole("button", { name: "Upload the PDF" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(writes).toEqual(["paper", "version", "file", "version", "file"]);
  expect(multipart).toEqual([]);
  expect(await device.gets()).toBe(0);
});

test("a PDF whose version cannot be named says the paper was added and the PDF was not", async ({ context, page }) => {
  await registerPasskey(context, page);
  await answerPapers(page, () => 200);
  await page.route(`**${api}/publication/pub1/version`, (route) =>
    route.fulfill({ status: 404, contentType: "text/plain", body: "gone" })
  );
  await signUp(page);
  const dialog = await lookUp(page);
  await dialog.getByLabel("PDF").setInputFiles(pdf("sleep.pdf"));
  await dialog.getByRole("button", { name: "Add to topic" }).click();

  await expect(dialog.getByRole("alert").filter({ hasText: /./ })).toHaveText(
    "The paper was added. Its PDF was not saved. The file is kept. This publication is no longer there."
  );
});

test("a member votes on a paper's screening, and its counts refresh", async ({ context, page }) => {
  await registerPasskey(context, page);
  await asMember(page);
  const paper: Paper = {
    id: "p1",
    recorded: "2026-01-02T00:00:00Z",
    topicId: "t1", publicationId: "pub1", authorId: "u1",
    publication,
  };
  const screen: PropSigned = {
    id: "s1",
    recorded: "2026-01-03T00:00:00Z",
    authorId: "u2",
    content: {
      topicId: "t1",
      type: Prop_Type.PaperScreen,
      description: "It fits the topic's criteria.",
      subject: { paperId: "p1" },
    },
  };
  // The server stores a subject unchecked, so a prop about another paper may come back.
  const stray: PropSigned = {
    ...screen,
    id: "s2",
    content: { ...screen.content!, description: "About another paper.", subject: { paperId: "p9" } },
  };
  const votes: VoteSigned[] = [];
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
  await page.route(`**${api}/topic/t1/prop?*`, (route) =>
    route.fulfill(json({ items: new URL(route.request().url()).searchParams.has("paperId") ? [screen, stray] : [screen] }))
  );
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: votes })));
  await page.route(`**${api}/topic/t1/prop/s1/vote`, (route) => {
    const body = route.request().postDataJSON();
    const vote: VoteSigned = { recorded: "2026-01-04T00:00:00Z", content: body.content };
    votes.push(vote);
    return route.fulfill(json(vote));
  });

  await signUp(page);
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: /^Screen 2021\sSmith$/ }).click();
  const drawer = page.getByRole("dialog", { name: /^Screen 2021\sSmith$/ });
  await expect(drawer.getByText("It fits the topic's criteria.")).toBeVisible();
  await expect(drawer.getByText("About another paper.")).toHaveCount(0);
  await expect(drawer.getByText(/· no votes$/)).toBeVisible();

  await drawer.getByRole("button", { name: "Vote", exact: true }).click();
  const vote = page.getByRole("dialog", { name: "Vote on the screening" });
  await vote.getByRole("radio", { name: /^For\b/ }).check();
  await vote.getByRole("button", { name: "Cast vote" }).click();

  await expect(vote).toHaveCount(0);
  await expect(drawer.getByText(/· 1 for · Your vote: For$/)).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Change your vote" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Propose", exact: true })).toHaveCount(0);
  expect(votes).toHaveLength(1);
  expect(votes[0].content).toMatchObject({ propId: "s1", position: "For" });

  await page.keyboard.press("Escape");
  await expect(page.getByRole("row", { name: /2021\sSmith/ })).toContainText("Title and abstract proposed · 1 for");
});

test("a screening the server refuses with a 422 says the paper isn't the topic's", async ({ context, page }) => {
  await registerPasskey(context, page);
  await asMember(page);
  const paper: Paper = {
    id: "p1",
    recorded: "2026-01-02T00:00:00Z",
    topicId: "t1", publicationId: "pub1", authorId: "u1",
    publication,
  };
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  const proposed: unknown[] = [];
  await page.route(`**${api}/topic/t1/prop`, (route) => {
    proposed.push(route.request().postDataJSON().content);
    return route.fulfill({ status: 422, contentType: "text/plain", body: "subject is not a paper of the topic" });
  });

  await signUp(page);
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: /^Screen 2021\sSmith$/ }).click();
  const drawer = page.getByRole("dialog", { name: /^Screen 2021\sSmith$/ });
  await drawer.getByRole("button", { name: "Propose" }).click();

  await expect(drawer.getByText("This paper isn't part of this topic.")).toBeVisible();
  expect(proposed).toMatchObject([{ type: Prop_Type.PaperScreen, subject: { paperId: "p1" } }]);
});

test("a proposed screening folds the form behind Propose another screening", async ({ context, page }) => {
  await registerPasskey(context, page);
  await asMember(page);
  const paper: Paper = {
    id: "p1",
    recorded: "2026-01-02T00:00:00Z",
    topicId: "t1", publicationId: "pub1", authorId: "u1",
    publication,
  };
  const props: PropSigned[] = [];
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: props })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/prop`, (route) => {
    const prop: PropSigned = { id: "s1", recorded: "2026-01-03T00:00:00Z", authorId: "u1", content: route.request().postDataJSON().content };
    props.push(prop);
    return route.fulfill(json(prop));
  });

  await signUp(page);
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: /^Screen 2021\sSmith$/ }).click();
  const drawer = page.getByRole("dialog", { name: /^Screen 2021\sSmith$/ });
  await drawer.getByRole("button", { name: "Propose", exact: true }).click();

  await expect(drawer.getByRole("button", { name: "Propose another screening" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Propose", exact: true })).toHaveCount(0);
});
