import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, json, test } from "./app";

// React reports the caught render error on the console from the app's bundle, and the browser logs the protocol's 404.
test.use({ signedIn: true, tolerated: [/^TypeError: Cannot read properties of undefined \(reading 'toLowerCase'\)/, `${api}/topic/t1/protocol`] });

// A broken paper carries an identifier with no scheme, a record the page cannot draw.
const paper = (broken: boolean) => ({
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1",
  publicationId: "pub1",
  authorId: "u1",
  publication: { id: "pub1", recorded: "2026-01-01T00:00:00Z", identifiers: broken ? [{ value: "10.1/x" }] : [], title: "A trial", journal: "", published: { year: "2021", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [{ family: "Smith", given: "A", literal: "", orcid: "" }] },
});

test("a page that throws keeps the shell and the topic's stages, says so, and draws again on Try again", async ({ page }) => {
  let broken = true;
  // The dashboard's other reads, each empty; a topic with no protocol reads as a 404.
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|question)(/.*)?(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/protocol`, (route) => route.fulfill({ status: 404, ...json({}) }));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [paper(broken)] })),
  );
  await page.goto("/topics/t1/topic-dashboard");

  await expect(page.getByRole("heading", { name: "This page could not be drawn.", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Topic stages" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute("href", "/dashboard");
  await expect(page.getByText("Something went wrong!")).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);

  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  const papersCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Papers", level: 2 }) });
  await expect(papersCard.getByRole("link", { name: "Paper: 2021 Smith" })).toBeVisible();
  // A section that throws once its read lands puts the error back, so the page holds after the protocol draws.
  await expect(page.getByText("This topic has no protocol yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
});
