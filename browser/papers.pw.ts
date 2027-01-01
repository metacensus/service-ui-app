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
  Vote_Position,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { passkeyReasons } from "../src/lib/passkey";
import { axe, expect, holdDevice, registerPasskey, settled, signUp, test } from "./app";

test.use({ tolerated: [`${api}/publication-version/v1/file`, `${api}/topic/t1/prop`, `${api}/topic/t1/prop/s1/vote`, `${api}/publication/pub1/version`, `${api}/publication/pub1/file`] });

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

/** The paper page's reads for p1, answered over `paper`'s publication with no files, and its Screening section opened. */
const openScreening = async (page: Page, paper: Paper) => {
  await page.route(`**${api}/topic/t1/paper/p1`, (route) => route.fulfill(json(paper)));
  await page.route(`**${api}/publication/pub1/version`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [] })));
  await page.goto("/topics/t1/topic-papers/p1");
  return page.getByRole("region", { name: "Screening" });
};

const lookUp = async (page: Page) => {
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: "Add by DOI or PMID" }).click();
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
    await expect(page.getByRole("link", { name: /^Paper: 2021\sSmith/ })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const name of ["Add by DOI or PMID", "Columns"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    const screen = page.getByRole("button", { name: /^Screen 2021\sSmith/ });
    await screen.scrollIntoViewIfNeeded();
    await expect(screen).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });

  test("the table shows Paper, Screening and Added, and the column menu adds the rest", async ({ page }) => {
    await answerPapers(page, () => 200);
    const paper: Paper = { id: "p1", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    await page.goto("/topics/t1/topic-papers");
    const table = page.getByRole("grid", { name: "Papers" });
    await expect(table.getByRole("columnheader")).toHaveText(["Paper", "Screening", "Added"]);
    await expect(table.getByText("Journal of Sleep")).toHaveCount(0);

    await page.getByRole("button", { name: "Columns" }).click();
    for (const name of ["Title", "Journal", "Published", "Identifiers"]) await page.getByRole("menuitemcheckbox", { name }).click();
    await page.keyboard.press("Escape");

    await expect(table.getByRole("columnheader")).toHaveText(["Paper", "Screening", "Added", "Title", "Journal", "Published", "Identifiers"]);
    await expect(table.getByText("Sleep and memory", { exact: true })).toBeVisible();
    await expect(table.getByText("Journal of Sleep")).toBeVisible();
    await expect(table.getByText("PMID 12345")).toBeVisible();
  });

  test("the search finds a paper by its year, surname or a title word, and a click on the row opens nothing", async ({ page }) => {
    await answerPapers(page, () => 200);
    const another: Paper = {
      id: "p2", recorded: "2026-01-03T00:00:00Z", topicId: "t1", publicationId: "pub2", authorId: "u1",
      publication: { ...publication, id: "pub2", title: "Melatonin trial", published: { ...publication.published!, year: "2019" }, authors: [{ family: "Jones", given: "Ada", literal: "", orcid: "" }] },
    };
    const first: Paper = { id: "p1", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [first, another] })));
    await page.goto("/topics/t1/topic-papers");
    const search = page.getByRole("searchbox", { name: "Search papers" });
    const rows = page.getByRole("grid", { name: "Papers" }).getByRole("row");
    await expect(rows).toHaveCount(3);

    for (const [text, found] of [["2019", /2019\sJones/], ["smith", /2021\sSmith/], ["melatonin", /2019\sJones/]] as const) {
      await search.fill(text);
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(1)).toContainText(found);
    }
    await search.fill("");
    await rows.nth(1).getByRole("rowheader").click({ position: { x: 2, y: 2 } });
    await expect(page).toHaveURL(/\/topic-papers$/);
  });

  test("the Screening cell opens the paper's drawer with its abstract, files and screening, and closing it removes the address's paper", async ({ page }) => {
    await answerPapers(page, () => 200);
    const paper: Paper = { id: "p1", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    await page.route(`**${api}/publication/pub1/version`, (route) => route.fulfill(json({ items: [] })));
    await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [] })));
    await page.goto("/topics/t1/topic-papers");

    await page.getByRole("button", { name: /^Screen 2021\sSmith/ }).click();

    await expect(page).toHaveURL(/\/topic-papers\?paper=p1$/);
    const drawer = page.getByRole("dialog", { name: /^2021\sSmith$/ });
    await expect(drawer.getByText("Sleep helps memory.")).toBeVisible();
    await expect(drawer.getByText("Journal of Sleep")).toBeVisible();
    await expect(drawer.getByRole("heading", { name: "Full text" })).toBeVisible();
    await expect(drawer.getByText("No PDF yet")).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Read the paper on its page" })).toHaveAttribute("href", "/topics/t1/topic-papers/p1");
    await expect(drawer.getByRole("button", { name: "Propose and vote", exact: true })).toBeVisible();

    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/topic-papers$/);

    await page.goto("/topics/t1/topic-papers?paper=p1");
    await expect(page.getByRole("dialog", { name: /^2021\sSmith$/ })).toBeVisible();
  });

  test("opening and closing the drawer keeps the address's view", async ({ page }) => {
    await answerPapers(page, () => 200);
    const paper: Paper = { id: "p1", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    await page.route(`**${api}/publication/pub1/version`, (route) => route.fulfill(json({ items: [] })));
    await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [] })));
    await page.goto("/topics/t1/topic-papers?view=papers");

    await page.getByRole("button", { name: /^Screen 2021\sSmith/ }).click();
    await expect(page).toHaveURL(/\/topic-papers\?view=papers&paper=p1$/);
    const drawer = page.getByRole("dialog", { name: /^2021\sSmith$/ });
    await drawer.getByRole("button", { name: "Close" }).click();

    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/topic-papers\?view=papers$/);
  });

  test("a non-member's drawer shows the files and the screening, read-only", async ({ page }) => {
    await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u2" }] })));
    await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: [] })));
    await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
    const paper: Paper = { id: "p1", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u2", publication };
    const file: PublicationFile = { id: "f1", recorded: "2026-01-02T09:00:00Z", publicationVersionId: "v1", sha256: "ab".repeat(32), name: "Smith 2021.pdf", authorId: "u2" };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    await page.route(`**${api}/publication/pub1/version`, (route) => route.fulfill(json({ items: [version] })));
    await page.route(`**${api}/publication/pub1/file`, (route) => route.fulfill(json({ items: [file] })));
    await page.route(`**${api}/user/u1`, (route) => route.fulfill(json({ id: "u1", recorded: "2026-01-01T00:00:00Z", content: { name: "Test User", email: "test@example.com", country: "US" } })));
    await page.route(`**${api}/user/u2`, (route) => route.fulfill(json({ id: "u2", recorded: "2026-01-01T00:00:00Z", content: { name: "Bo" } })));
    await page.goto("/topics/t1/topic-papers?paper=p1");

    const drawer = page.getByRole("dialog", { name: /^2021\sSmith$/ });
    await expect(drawer.getByText(/^Smith 2021\.pdf · /)).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Read the paper on its page" })).toBeVisible();
    await expect(drawer.getByRole("button", { name: /Propose|Cast vote|Upload/ })).toHaveCount(0);
    await expect(drawer.getByText("A member proposes that the paper passes a screening", { exact: false })).toBeVisible();
  });

  test("on the paper page a keyless Propose gives its reason", async ({ page }) => {
    await answerPapers(page, () => 200);
    const paper: Paper = {
      id: "p1",
      recorded: "2026-01-02T00:00:00Z",
      topicId: "t1", publicationId: "pub1", authorId: "u1",
      publication,
    };
    await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
    const screening = await openScreening(page, paper);
    await expect(screening.getByRole("button", { name: "Propose and vote", exact: true })).toHaveAccessibleDescription(passkeyReasons.unset);
  });

  test("two dropped PDFs are refused before anything is signed", async ({ page }) => {
    const writes = await answerPapers(page, () => 200);
    const dialog = await lookUp(page);
    const box = (await dialog.boundingBox())!;
    // A modal keeps the page's scrollbar gutter, so the dialog centres in the box a fixed element fills beside it.
    const area = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText = "position: fixed; inset: 0";
      document.body.append(probe);
      const { width, height } = probe.getBoundingClientRect();
      probe.remove();
      return { width, height };
    });
    expect(Math.abs(box.x * 2 + box.width - area.width)).toBeLessThan(2);
    expect(Math.abs(box.y * 2 + box.height - area.height)).toBeLessThan(2);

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
  await expect(dialog.getByText("Added with its PDF.")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open the paper" })).toBeVisible();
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
  const screening = await openScreening(page, paper);
  await expect(screening.getByText("It fits the topic's criteria.")).toBeVisible();
  await expect(screening.getByText("About another paper.")).toHaveCount(0);
  await expect(screening.getByText(/· no votes$/)).toBeVisible();

  await screening.getByRole("radio", { name: /^For\b/ }).check();
  await screening.getByRole("button", { name: "Cast vote" }).click();

  await expect(screening.getByText(/· 1 for · Your vote: For$/)).toBeVisible();
  await expect(screening.getByRole("button", { name: "Change your vote" })).toBeVisible();
  await expect(screening.getByRole("button", { name: "Propose and vote", exact: true })).toHaveCount(0);
  expect(votes).toHaveLength(1);
  expect(votes[0].content).toMatchObject({ propId: "s1", position: "For" });

  await page.goto("/topics/t1/topic-papers");
  await expect(page.getByRole("row", { name: /2021\sSmith/ })).toContainText("Title and abstract: passing (1–0)");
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
    if (route.request().method() !== "POST") return route.fallback();
    proposed.push(route.request().postDataJSON().content);
    return route.fulfill({ status: 422, contentType: "text/plain", body: "subject is not a paper of the topic" });
  });

  await signUp(page);
  const screening = await openScreening(page, paper);
  await screening.getByRole("button", { name: "Propose and vote" }).click();

  await expect(screening.getByText("This paper isn't part of this topic.")).toBeVisible();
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
    if (route.request().method() !== "POST") return route.fallback();
    const prop: PropSigned = { id: "s1", recorded: "2026-01-03T00:00:00Z", authorId: "u1", content: route.request().postDataJSON().content };
    props.push(prop);
    return route.fulfill(json(prop));
  });
  await page.route(`**${api}/topic/t1/prop/s1/vote`, (route) =>
    route.fulfill(json({ recorded: "2026-01-04T00:00:00Z", content: route.request().postDataJSON().content }))
  );

  await signUp(page);
  const screening = await openScreening(page, paper);
  await screening.getByRole("button", { name: "Propose and vote", exact: true }).click();

  await expect(screening.getByRole("button", { name: "Propose another screening" })).toBeVisible();
  await expect(screening.getByRole("button", { name: "Propose and vote", exact: true })).toHaveCount(0);
});

const paperRow: Paper = { id: "p1", recorded: "2026-01-02T00:00:00Z", topicId: "t1", publicationId: "pub1", authorId: "u1", publication };

test("proposing a screening casts the proposer's vote, and a failed vote is retried alone", async ({ context, page }, info) => {
  await registerPasskey(context, page);
  await asMember(page);
  const props: PropSigned[] = [];
  const votes: VoteSigned[] = [];
  const written: string[] = [];
  let voteStatus = 500;
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paperRow] })));
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: props })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: votes })));
  await page.route(`**${api}/topic/t1/prop`, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    written.push("prop");
    const prop: PropSigned = { id: "s1", recorded: "2026-01-03T00:00:00Z", authorId: "u1", content: route.request().postDataJSON().content };
    props.push(prop);
    return route.fulfill(json(prop));
  });
  await page.route(`**${api}/topic/t1/prop/s1/vote`, (route) => {
    written.push("vote");
    if (voteStatus !== 200) return route.fulfill({ status: voteStatus, contentType: "text/plain", body: "failed" });
    const vote: VoteSigned = { recorded: "2026-01-04T00:00:00Z", content: route.request().postDataJSON().content };
    votes.push(vote);
    return route.fulfill(json(vote));
  });

  await signUp(page);
  const screening = await openScreening(page, paperRow);
  await expect(screening.getByRole("radio", { name: /^For\b/ })).toBeChecked();
  await screening.getByLabel("Reason (optional)").fill("It fits.");
  await screening.getByRole("button", { name: "Propose and vote", exact: true }).scrollIntoViewIfNeeded();
  await screening.getByRole("button", { name: "Propose and vote", exact: true }).click();

  await expect.poll(() => written).toEqual(["prop", "vote"]);
  await expect(screening.getByRole("alert").filter({ hasText: /./ })).toContainText("The screening was proposed.");
  await expect(screening.getByRole("alert").filter({ hasText: /./ })).toContainText("your vote");
  await page.screenshot({ path: info.outputPath("vote-failed.png") });

  voteStatus = 200;
  await screening.getByRole("button", { name: "Cast your vote", exact: true }).click();
  await expect(screening.getByText(/· 1 for · Your vote: For$/)).toBeVisible();
  expect(written).toEqual(["prop", "vote", "vote"]);
  expect(votes[0].content).toMatchObject({ propId: "s1", position: "For", explanation: "It fits." });

  await page.goto("/topics/t1/topic-papers");
  await expect(page.getByRole("row", { name: /2021\sSmith/ })).toContainText("Title and abstract: passing (1–0)");
});

test("the form offers the stage after the one that is passing, and the list's facet names the states", async ({ context, page }) => {
  await registerPasskey(context, page);
  await asMember(page);
  const screen: PropSigned = {
    id: "s1",
    recorded: "2026-01-03T00:00:00Z",
    authorId: "u1",
    content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "It fits.", subject: { paperId: "p1" } },
  };
  const vote: VoteSigned = {
    recorded: "2026-01-04T00:00:00Z",
    content: { topicId: "t1", propId: "s1", userId: "u1", position: Vote_Position.For, explanation: "", citations: [] },
  };
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paperRow] })));
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: [screen] })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [vote] })));

  await signUp(page);
  await page.goto("/topics/t1/topic-papers");
  const row = page.getByRole("row", { name: /2021\sSmith/ });
  await expect(row).toContainText("Title and abstract: passing (1–0)");

  const screening = await openScreening(page, paperRow);
  await screening.getByRole("button", { name: "Propose another screening" }).click();
  await expect(screening.getByRole("radio", { name: "Full text" })).toBeChecked();
});

test("after Add paper, the dialog offers the paper's page and Add another", async ({ context, page }) => {
  await registerPasskey(context, page);
  await answerPapers(page, () => 200);
  await signUp(page);
  const dialog = await lookUp(page);
  await dialog.getByRole("button", { name: "Add to topic" }).click();

  await expect(dialog.getByText("Added.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open the paper" })).toHaveAttribute("href", "/topics/t1/topic-papers/p1");
  await dialog.getByRole("button", { name: "Add another" }).click();
  await expect(dialog.getByLabel("DOI or PMID")).toHaveValue("");
});

/** The papers route answers `rows` as the topic's papers and, once a POST adds one, `added`. */
const answerTopicPapers = async (page: Page, rows: Paper[], added?: Paper) => {
  let taken = false;
  await page.route(`**${api}/topic/t1/paper`, (route) => {
    if (route.request().method() === "POST" && added) {
      taken = true;
      return route.fulfill(json(added));
    }
    return route.fulfill(json({ items: taken && added ? [...rows, added] : rows }));
  });
};

const papersOf = (n: number): Paper[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    recorded: "2026-01-02T00:00:00Z",
    topicId: "t1",
    publicationId: "pub1",
    authorId: "u1",
    publication: { ...publication, authors: [{ family: `Family${i + 1}`, given: "Ada", literal: "", orcid: "" }] },
  }));

const viewLink = (page: Page, name: string | RegExp) => page.getByRole("navigation", { name: "Papers views" }).getByRole("link", { name });

test.describe("the papers views", () => {
  test.use({ signedIn: true });

  test("a topic with no papers opens on Search PubMed, and one with papers on its papers, the tab reading the count", async ({ page }) => {
    await answerPapers(page, () => 200);
    await page.goto("/topics/t1/topic-papers");
    await expect(viewLink(page, "Search PubMed")).toHaveAttribute("aria-current", "page");
    await expect(page.getByLabel("Search term")).toBeVisible();
    await expect(page.getByRole("button", { name: "Import from PubMed" })).toHaveCount(0);

    await answerTopicPapers(page, papersOf(2));
    await page.goto("/topics/t1/topic-papers");
    await expect(viewLink(page, "Papers · 2")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("row", { name: /2021\sFamily1/ }).first()).toBeVisible();
    await expect(page.getByLabel("Search term")).toHaveCount(0);
  });

  test("?view=search opens the search over papers, and switching views updates the address", async ({ page }) => {
    await answerPapers(page, () => 200);
    await answerTopicPapers(page, papersOf(2));
    await page.goto("/topics/t1/topic-papers?view=search");
    await expect(viewLink(page, "Search PubMed")).toHaveAttribute("aria-current", "page");
    await expect(page.getByLabel("Search term")).toBeVisible();

    await viewLink(page, "Papers · 2").click();
    await expect(page).toHaveURL(/\/topic-papers\?view=papers$/);
    await expect(page.getByRole("row", { name: /2021\sFamily1/ }).first()).toBeVisible();

    await viewLink(page, "Search PubMed").click();
    await expect(page).toHaveURL(/\/topic-papers\?view=search$/);
    await expect(page.getByLabel("Search term")).toBeVisible();
  });

  test("Add by DOI or PMID sits beside both views and opens its dialog", async ({ page }) => {
    await answerPapers(page, () => 200);
    await answerTopicPapers(page, papersOf(1));
    for (const view of ["papers", "search"]) {
      await page.goto(`/topics/t1/topic-papers?view=${view}`);
      await page.getByRole("button", { name: "Add by DOI or PMID" }).click();
      await expect(page.getByRole("dialog").getByLabel("DOI or PMID")).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });

  test("the search view puts the topic's question on one line above the term", async ({ page }) => {
    await answerPapers(page, () => 200);
    const question: PropSigned = {
      id: "q1",
      recorded: "2026-01-01T00:00:00Z",
      authorId: "u1",
      content: { topicId: "t1", type: Prop_Type.TopicQuestion, description: "Does sleep help memory?" } as PropSigned["content"],
    };
    // The screening reads filter by type and get none; the question's read has no filter.
    await page.route(`**${api}/topic/t1/prop*`, (route) =>
      route.fulfill(json({ items: new URL(route.request().url()).searchParams.has("type") ? [] : [question] }))
    );
    await page.goto("/topics/t1/topic-papers?view=search");
    const line = page.getByText("Question: Does sleep help memory?");
    await expect(line).toBeVisible();
    const [above, term] = [await line.boundingBox(), await page.getByLabel("Search term").boundingBox()];
    expect(above!.y).toBeLessThan(term!.y);
    expect(above!.height).toBeLessThan(40);
  });

  test("a non-member sees the papers alone, with no Search PubMed and no Add", async ({ page }) => {
    await answerPapers(page, () => 200);
    await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u2" }] })));
    await page.route(`**${api}/user/u2`, (route) => route.fulfill(json({ id: "u2", name: "Other Member" })));
    await answerTopicPapers(page, papersOf(2));
    await page.goto("/topics/t1/topic-papers?view=search");
    await expect(page.getByRole("row", { name: /2021\sFamily1/ }).first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Papers views" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add by DOI or PMID" })).toHaveCount(0);
    await expect(page.getByLabel("Search term")).toHaveCount(0);
  });
});

test("a list of identifiers is looked up, one row each, and the chosen ones added in one run", async ({ context, page }) => {
  await registerPasskey(context, page);
  const writes = await answerPapers(page, () => 200);
  const second: Publication = {
    ...publication,
    id: "pub2",
    identifiers: [{ scheme: Identifier_Scheme.Pmid, value: "67890" }],
    authors: [{ family: "Jones", given: "Bo", literal: "", orcid: "" }],
  };
  await page.route(`**${api}/publication`, (route) =>
    route.fulfill(json(route.request().postDataJSON().identifier.value === "67890" ? second : publication))
  );
  await signUp(page);
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("button", { name: "Add by DOI or PMID" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("DOI or PMID").fill("12345, 67890\nnope");
  await dialog.getByRole("button", { name: "Look up" }).click();

  await expect(dialog.getByRole("row", { name: /2021\sSmith/ })).toBeVisible();
  await expect(dialog.getByRole("row", { name: /2021\sJones/ })).toBeVisible();
  await expect(dialog.getByText("nope is not a DOI, a PMID or a PMCID.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Add 2 selected" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Add 2 selected" }).click();

  await expect(dialog.getByText("2 of 2 done.")).toBeVisible();
  expect(writes).toEqual(["paper", "paper"]);
});

test("an import stays open on its summary, and the papers view then counts and lists what it added", async ({ context, page }) => {
  await registerPasskey(context, page);
  await answerPapers(page, () => 200);
  const added: Paper = { ...papersOf(1)[0], id: "p9" };
  await answerTopicPapers(page, [], added);
  await page.route(`**${api}/topic/t1/hit*`, (route) =>
    route.fulfill(json({ items: [{ publication: { ...publication, id: "" } }], searched: "2026-01-02T00:00:00Z" }))
  );
  await page.route(`**${api}/publication*`, (route) => route.fulfill(json(publication)));
  await signUp(page);
  await page.goto("/topics/t1/topic-papers");
  await page.getByLabel("Search term").fill("sleep");
  await page.getByRole("button", { name: "Search PubMed" }).click();
  const select = page.getByRole("row", { name: /2021\sSmith/ }).getByRole("checkbox");
  // The hits table redraws as the search settles, so the check retries until it holds.
  await expect(async () => {
    await select.focus();
    if (!(await select.isChecked())) await page.keyboard.press("Space");
    await expect(select).toBeChecked({ timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Add 1 selected" }).click();

  await expect(page.getByText("1 of 1 done.")).toBeVisible();
  await expect(viewLink(page, "Papers · 1")).toBeVisible();
  const list = page.getByRole("link", { name: "Show the topic's papers" });
  await list.scrollIntoViewIfNeeded();
  await expect(list).toHaveAttribute("href", "/topics/t1/topic-papers?view=papers");
  await list.click();
  await expect(viewLink(page, "Papers · 1")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("row", { name: /2021\sFamily1/ }).first()).toBeVisible();
});
