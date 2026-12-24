import { apiPrefix as api } from "@metacensus/library-api";
import { axe, expect, json, test } from "./app";

// React reports the caught render error on the console from the app's bundle.
test.use({ signedIn: true, tolerated: [".js"] });

const paper = (identifiers: unknown) => ({
  id: "p1",
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1",
  publicationId: "pub1",
  authorId: "u1",
  publication: { id: "pub1", recorded: "2026-01-01T00:00:00Z", identifiers, title: "A trial", journal: "", published: { year: "2021", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [{ family: "Smith", given: "A", literal: "", orcid: "" }] },
});

test("a page that throws keeps the shell and the topic's stages, says so, and draws again on Try again", async ({ page }) => {
  // An identifier with no scheme is a record the page cannot draw.
  let broken = true;
  // The dashboard's other reads, each empty.
  await page.route(new RegExp(`${api}/topic/t1/(prop|vote|question|protocol)(/.*)?(\\?.*)?$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [paper(broken ? [{ value: "10.1/x" }] : [])] })),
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
});
