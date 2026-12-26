import { AnalysisSandbox_Kind, AnalysisSession_State, apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { NOT_CONNECTED } from "../src/features/workbench/chat/seam";
import { NO_SANDBOX, NOT_READ, PENDING } from "../src/features/workbench/chat/thread";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

const width = async (page: Page, name: string, role: "complementary" | "region") =>
  (await page.getByRole(role, { name }).boundingBox())!.width;

/** Opens `path` over the fake, its agent answering the nth message with `replies[n]`, or its message routes answering `refused`. */
async function open(page: Page, path: string, { replies, refused, session, unserved }: { replies?: AgentMessage[][]; refused?: number; unserved?: boolean; session?: AnalysisSession_State.Idle | AnalysisSession_State.Failed } = {}) {
  // as2's result names its studies' papers.
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }));
  const fake = createFake({ replies, session });
  await serveFake(page, fake);
  if (refused)
    await page.route(`**${api}/topic/t1/analysis-spec/as2/message**`, (route) =>
      route.fulfill({ status: refused, json: { error: "Refused.", code: "refused" } }),
    );
  if (unserved)
    await page.route(`**${api}/topic/t1/analysis-spec/as2/session`, (route) =>
      route.fulfill({ status: 501, json: { error: "Not served yet.", code: "unimplemented" } }),
    );
  await page.goto(path);
  return { fake, latest: (id: string) => fake.state().specs.filter((s) => s.id === id).at(-1)! };
}

test("the chat is a 400px pane beside the canvas, and folds to a 48px rail only at the member's hand", async ({ page }) => {
  await open(page, "/topics/t1/topic-workbench/as2");
  await expect(page.getByRole("heading", { name: "Risk by dose", level: 1 })).toBeVisible();

  const chat = await width(page, "Stats agent", "complementary");
  const canvas = await width(page, "Canvas", "region");
  expect(chat).toBe(400);
  expect(canvas).toBeGreaterThan(800);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  expect(await width(page, "Stats agent", "complementary")).toBe(48);
  expect(await width(page, "Canvas", "region")).toBe(canvas + 352);
  await expect(page.getByRole("button", { name: "Open Stats agent" })).toBeFocused();

  await page.getByRole("button", { name: "Open Stats agent" }).click();
  expect(await width(page, "Stats agent", "complementary")).toBe(400);
  await expect(page.getByRole("textbox", { name: "Message the agent" })).toBeFocused();
});

test("the thread starts empty, with three suggestions above a composer that is never disabled", async ({ page }) => {
  await open(page, "/topics/t1/topic-workbench/as2");
  const chat = page.getByRole("complementary", { name: "Stats agent" });

  await expect(chat.getByRole("heading", { name: "Stats agent" })).toBeVisible();
  await expect(chat.getByText("Python · fixed")).toBeVisible();
  await expect(chat.getByRole("list", { name: "Thread" }).getByRole("listitem")).toHaveCount(0);
  await expect(chat.getByRole("list", { name: "Suggestions" }).getByRole("button")).toHaveCount(3);
  await expect(chat.getByRole("textbox", { name: "Message the agent" })).toBeEnabled();
  await expect(chat.getByRole("button", { name: "Send" })).toBeEnabled();

  const composer = (await chat.getByRole("textbox", { name: "Message the agent" }).boundingBox())!;
  const pane = (await chat.boundingBox())!;
  expect(pane.y + pane.height - (composer.y + composer.height)).toBeLessThan(80);
});

test.describe("a refused thread", () => {
  // The browser logs each refused read and send.
  test.use({ tolerated: ["/message", "/message?after=0"] });

  test("while the message routes answer 501, the agent answers that it is not connected", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { refused: 501 });
    const chat = page.getByRole("complementary", { name: "Stats agent" });
    await expect(chat.getByRole("list", { name: "Thread" }).getByRole("listitem")).toHaveCount(0);

    await chat.getByRole("textbox", { name: "Message the agent" }).fill("Which studies pool?");
    await chat.getByRole("button", { name: "Send" }).click();

    const thread = chat.getByRole("list", { name: "Thread" });
    const mine = thread.getByRole("listitem").filter({ hasText: "Which studies pool?" });
    await expect(mine).toBeVisible();
    await expect(thread.getByText(NOT_CONNECTED)).toBeVisible();
    await expect(chat.getByRole("list", { name: "Suggestions" })).toHaveCount(0);
    await expect(chat.getByRole("textbox", { name: "Message the agent" })).toHaveValue("");

    const message = (await mine.boundingBox())!;
    const list = (await thread.boundingBox())!;
    expect(list.x + list.width - (message.x + message.width)).toBeLessThan(20);
    expect(message.width).toBeLessThan(list.width / 2);
  });

  test("any other failure shows the error state", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { refused: 500 });
    await expect(page.getByRole("complementary", { name: "Stats agent" }).getByText(NOT_READ)).toBeVisible();
  });
});

test("a sent message is pending until the agent's proposal is listed, a full-width block", async ({ page }) => {
  const spec = createFake().state().specs.filter((s) => s.id === "as2").at(-1)!;
  const { latest } = await open(page, "/topics/t1/topic-workbench/as2", {
    replies: [[{ text: "Narrows the question to adults.", proposal: proposalOver(spec, { question: "Risk by dose, adults" }) }]],
  });
  const chat = page.getByRole("complementary", { name: "Stats agent" });
  await chat.getByRole("list", { name: "Suggestions" }).getByRole("button").first().click();

  const thread = chat.getByRole("list", { name: "Thread" });
  await expect(thread.getByRole("listitem").filter({ hasText: "What does this data set hold?" })).toBeVisible();
  await expect(thread.getByText(PENDING)).toBeVisible();
  const block = chat.getByRole("listitem", { name: "Proposal" });
  await expect(block).toContainText("Narrows the question to adults.");
  await expect(thread.getByText(PENDING)).toHaveCount(0);
  expect((await block.boundingBox())!.width).toBeGreaterThan((await thread.boundingBox())!.width - 40);
  // as2 named no sandbox, so the send first wrote the one its run showed.
  expect(latest("as2").sandbox).toBe(AnalysisSandbox_Kind.StatsPython);
});

test("a new exploration is saved at Start, and its chat takes a message before any part of the question is set", async ({ page }) => {
  const { latest } = await open(page, "/topics/t1/topic-workbench", { replies: [[{ text: "It holds toxicity outcomes by variant." }]] });
  await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
  await page.getByRole("radio", { name: "R", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page).toHaveURL(/\/topic-workbench\/as-new-1$/);
  await expect(page.getByRole("heading", { name: "New exploration", level: 1 })).toBeVisible();
  await expect(page.getByText("R · fixed")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your data" })).toContainText("Not set");
  expect(latest("as-new-1")).toMatchObject({ revision: 1, sandbox: AnalysisSandbox_Kind.StatsR });
  const chat = page.getByRole("complementary", { name: "Stats agent" });
  await expect(chat.getByRole("list", { name: "Suggestions" }).getByRole("button")).toHaveCount(3);

  await chat.getByRole("list", { name: "Suggestions" }).getByRole("button").first().click();
  await expect(chat.getByRole("list", { name: "Thread" }).getByText("It holds toxicity outcomes by variant.")).toBeVisible();
});

test.describe("confirming a new exploration", () => {
  // The browser logs the confirmation the server refuses.
  test.use({ tolerated: ["/confirmation"] });

  test("names the parts of the question still unset", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench");
    await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page).toHaveURL(/as-new-1$/);

    const studies = page.getByRole("region", { name: "Studies" });
    await studies.getByRole("button", { name: /^Confirm/ }).click();
    await expect(studies.getByText("The studies can't be confirmed until the question is complete: set its Outcome, Exposure, Comparator and Measure under Your data.")).toBeVisible();
  });
});

test.describe("reopened with no run and no sandbox in the address", () => {
  // The browser logs the send the server refuses.
  test.use({ tolerated: ["/message"] });

  test("a send asks for a sandbox, and the chip's choice is written to the spec", async ({ page }) => {
    const { latest } = await open(page, "/topics/t1/topic-workbench/as1");
    const chat = page.getByRole("complementary", { name: "Stats agent" });
    await chat.getByRole("list", { name: "Suggestions" }).getByRole("button").first().click();
    await expect(chat.getByText(NO_SANDBOX)).toBeVisible();

    await page.getByRole("combobox", { name: "Sandbox" }).selectOption("r");
    await expect(page).toHaveURL(/\/topic-workbench\/as1\?sandbox=r$/);
    await expect(page.getByText("R · fixed")).toBeVisible();
    await expect.poll(() => latest("as1").sandbox).toBe(AnalysisSandbox_Kind.StatsR);
  });
});

test.describe("the agent's dot", () => {
  const dot = (page: Page) => page.getByRole("complementary", { name: "Stats agent" }).getByRole("img", { name: /^(Connected|Working|Not connected)/ });

  test("reads Connected while the session is idle, naming it for assistive technology and in its tooltip", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2");
    await expect(dot(page)).toHaveAttribute("aria-label", "Connected");
    await dot(page).focus();
    await expect(page.locator(".mc-tooltip")).toHaveText("Connected");
  });

  test("reads Working, since when, while a reply is due, and Connected once it posts", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { replies: [[{ text: "Here it is." }]] });
    await page.getByRole("button", { name: "What does this data set hold?" }).click();
    await expect(dot(page)).toHaveAttribute("aria-label", /^Working since /);
    await expect(page.getByText("Here it is.")).toBeVisible();
    await expect(dot(page)).toHaveAttribute("aria-label", /^Connected since /);
  });

  test("reads Not connected when the session failed", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { session: AnalysisSession_State.Failed });
    await expect(dot(page)).toHaveAttribute("aria-label", "Not connected");
  });

  test("stops reading the session once it has failed, though a reply stays due", async ({ page }) => {
    const reads: string[] = [];
    page.on("request", (request) => request.url().endsWith("/analysis-spec/as2/session") && reads.push(request.url()));
    await open(page, "/topics/t1/topic-workbench/as2", { session: AnalysisSession_State.Failed });
    await expect(dot(page)).toHaveAttribute("aria-label", "Not connected");
    await page.getByRole("button", { name: "What does this data set hold?" }).click();
    await expect(page.getByText(PENDING)).toBeVisible();
    await page.waitForTimeout(4000);
    expect(reads).toHaveLength(1);
  });

  test.describe("an unserved session route", () => {
    // The browser logs the refused read.
    test.use({ tolerated: ["/session"] });

    test("reads Not connected", async ({ page }) => {
      await open(page, "/topics/t1/topic-workbench/as2", { unserved: true });
      await expect(dot(page)).toHaveAttribute("aria-label", "Not connected");
    });
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the canvas takes the width and the chat stacks under it, with nothing scrolling sideways", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2");
    await expect(page.getByRole("heading", { name: "Risk by dose", level: 1 })).toBeVisible();
    const canvas = (await page.getByRole("region", { name: "Canvas" }).boundingBox())!;
    const chat = (await page.getByRole("complementary", { name: "Stats agent" }).boundingBox())!;
    expect(canvas.width).toBeGreaterThan(300);
    expect(chat.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});
